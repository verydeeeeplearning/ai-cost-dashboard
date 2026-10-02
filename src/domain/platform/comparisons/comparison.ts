import type {
  CalculationRun,
  ComparisonBasis,
  ComparisonSemantics,
} from '@/domain/platform/calculations/calculation-run'
import { compareWithBaseline, type BaselineComparison } from '@/domain/services/baseline-comparison'
import type { CostValue } from '@/domain/value-objects/cost-value'
import { basisIssues, sameCostScope, type ComparisonIssue } from './comparability'

export type { ComparisonIssue } from './comparability'

/** 저장 비교의 종류다. */
export const STORED_COMPARISON_KINDS = Object.freeze([
  'deployment_options',
  'price_refresh',
  'assumption_change',
  'engine_change',
  'mixed_change',
] as const)
export type StoredComparisonKind = (typeof STORED_COMPARISON_KINDS)[number]

/**
 * 두 실행 사이에 바뀐 항목이다. price는 공개·계약 가격 버전, selection은 선택 조합, assumption은 수요·기간·환율·
 * 성능·단가 조건 같은 비가격 가정, cost_scope는 비용 포함 범위, engine은 계산 엔진이다.
 */
export type ChangeDimension = 'price' | 'selection' | 'assumption' | 'cost_scope' | 'engine'

/** 가격 변경을 판단하는 실행의 가격 참조다. 부모 버전 ID가 아니라 실제 사용한 공개·계약 버전을 비교한다. */
export interface PriceReferences {
  readonly catalogReleaseId: string
  readonly publicReleaseId: string
  readonly contractReleaseId: string | null
}

export interface RunComparisonFacts extends Pick<CalculationRun, 'status' | 'completeness'> {
  readonly semantics?: ComparisonSemantics
  readonly basis: ComparisonBasis | null
  readonly engineVersion: string
  readonly prices: PriceReferences
}

const KIND_OF_DIMENSION: Readonly<Record<ChangeDimension, StoredComparisonKind>> = {
  price: 'price_refresh',
  selection: 'deployment_options',
  assumption: 'assumption_change',
  cost_scope: 'assumption_change',
  engine: 'engine_change',
}

function samePrices(left: PriceReferences, right: PriceReferences): boolean {
  return (
    left.catalogReleaseId === right.catalogReleaseId &&
    left.publicReleaseId === right.publicReleaseId &&
    left.contractReleaseId === right.contractReleaseId
  )
}

/**
 * 두 실행 사이에 바뀐 항목을 price, selection, assumption, cost_scope, engine 순서로 반환한다. 비가격 fingerprint
 * (assumptionHash)가 다르고 수요 fingerprint(demandHash)가 같으면 선택 조합만 바뀐 것이다. 선택 조합이 바뀌면 비용
 * 포함 범위도 함께 바뀌므로, 비용 포함 범위의 차이는 선택 변경에 포함한다. 수요 fingerprint가 없는 이전 실행은 선택
 * 변경으로 추정하지 않고 가정 변경으로 본다.
 */
export function changeDimensionsOf(
  baseline: RunComparisonFacts,
  target: RunComparisonFacts,
): ChangeDimension[] {
  const dimensions: ChangeDimension[] = []
  if (!samePrices(baseline.prices, target.prices)) dimensions.push('price')
  const left = baseline.basis,
    right = target.basis
  if (left !== null && right !== null) {
    if (left.basisVersion === 2 || right.basisVersion === 2) {
      const common = baseline.semantics !== undefined && target.semantics !== undefined
      const sameVersion = (left.basisVersion ?? 1) === (right.basisVersion ?? 1)
      if (common || sameVersion) {
        const leftFacts = baseline.semantics,
          rightFacts = target.semantics
        const selectionChanged = common
          ? leftFacts!.selection !== rightFacts!.selection
          : left.selectionHash !== right.selectionHash
        const priceChanged = common
          ? leftFacts!.price !== rightFacts!.price
          : left.priceHash !== right.priceHash
        const assumptionChanged = common
          ? leftFacts!.assumption !== rightFacts!.assumption ||
            leftFacts!.demand !== rightFacts!.demand
          : left.assumptionHash !== right.assumptionHash || left.demandHash !== right.demandHash
        if (priceChanged && !dimensions.includes('price')) dimensions.push('price')
        if (selectionChanged) dimensions.push('selection')
        if (assumptionChanged) dimensions.push('assumption')
        if ((!selectionChanged || assumptionChanged || priceChanged) && !sameCostScope(left, right))
          dimensions.push('cost_scope')
      }
      if (baseline.engineVersion !== target.engineVersion) dimensions.push('engine')
      return dimensions
    }
    const assumptionChanged = left.assumptionHash !== right.assumptionHash
    const selectionOnly =
      assumptionChanged && left.demandHash !== undefined && left.demandHash === right.demandHash
    if (selectionOnly) dimensions.push('selection')
    else if (assumptionChanged) dimensions.push('assumption')
    if (!selectionOnly && !sameCostScope(left, right)) dimensions.push('cost_scope')
  }
  if (baseline.engineVersion !== target.engineVersion) dimensions.push('engine')
  return dimensions
}

/** 바뀐 항목이 1개이면 그 항목의 종류이고, 2개 이상이면 mixed_change다. 바뀐 항목이 없으면 null이다. */
export function comparisonKindOf(
  dimensions: readonly ChangeDimension[],
): StoredComparisonKind | null {
  const kinds = new Set(dimensions.map((dimension) => KIND_OF_DIMENSION[dimension]))
  if (kinds.size === 0) return null
  return kinds.size === 1 ? [...kinds][0]! : 'mixed_change'
}

/**
 * 요청한 비교 종류가 실제 변경과 맞는지 확인한다. mixed_change는 사용자가 여러 변경을 함께 비교하겠다고 명시한
 * 것이므로, 변경이 하나라도 있으면 허용한다.
 */
export function requestedKindIssues(
  requested: StoredComparisonKind,
  dimensions: readonly ChangeDimension[],
): ComparisonIssue[] {
  const actual = comparisonKindOf(dimensions)
  const allowed = requested === 'mixed_change' ? actual !== null : requested === actual
  return allowed
    ? []
    : [{ code: 'KIND_MISMATCH', details: { requested, actual, dimensions: [...dimensions] } }]
}

/**
 * 두 실행을 비교할 수 없는 사유를 반환한다. 먼저 완료·완전 결과인지 확인하고, 비교 기준이 없는 이전 엔진 실행은
 * BASIS_MISSING이다. 다음으로 계산 통화, 기간, 업무 범위가 같은지 확인한다.
 */
export function comparabilityIssues(
  baseline: RunComparisonFacts,
  target: RunComparisonFacts,
): ComparisonIssue[] {
  const issues: ComparisonIssue[] = []
  const incomplete = [baseline, target].some(
    (run) => run.status !== 'completed' || run.completeness !== 'complete',
  )
  if (incomplete) issues.push({ code: 'INCOMPLETE_RESULT', details: {} })
  const missing = (
    [
      ['baseline', baseline],
      ['target', target],
    ] as const
  )
    .filter(([, run]) => run.basis === null)
    .map(([role]) => role)
  if (missing.length > 0) issues.push({ code: 'BASIS_MISSING', details: { runs: missing } })
  if (baseline.basis !== null && target.basis !== null)
    issues.push(...basisIssues(baseline.basis, target.basis))
  if (
    baseline.basis !== null &&
    target.basis !== null &&
    (baseline.basis.basisVersion ?? 1) !== (target.basis.basisVersion ?? 1) &&
    (baseline.semantics === undefined || target.semantics === undefined)
  )
    issues.push({
      code: 'BASIS_VERSION_MISMATCH',
      details: {
        baseline: baseline.basis.basisVersion ?? 1,
        target: target.basis.basisVersion ?? 1,
      },
    })
  return issues
}

/**
 * 원본 실행을 새 가격 실행과 직접 비교할 수 있는지 확인한다. 엔진이 현재 엔진과 다르거나 비교 기준이 없으면, 원본
 * 입력·가격·환율·성능으로 현재 엔진의 비교 기준 실행을 먼저 만들어야 한다.
 */
export function requiresEngineBaseline(source: RunComparisonFacts, currentEngine: string): boolean {
  return source.engineVersion !== currentEngine || source.basis === null
}

export interface RunAmounts {
  readonly periods: readonly {
    readonly periodId: string
    readonly label: string
    readonly amount: CostValue
  }[]
  readonly cumulative: CostValue
}

export interface AmountDifference extends BaselineComparison {
  readonly baseline: CostValue
  readonly target: CostValue
}

function difference(baseline: CostValue, target: CostValue): AmountDifference {
  return { baseline, target, ...compareWithBaseline(target, baseline) }
}

/**
 * 기간별·누적 금액의 차이와 증감률을 계산한다. 기준 금액이 0이면 증감률은 적용 불가이고, 미산정 금액은 차이도
 * 미산정이다. 기간은 기준 실행의 순서를 따르며, 비교 가능성은 호출하기 전에 확인한다.
 */
export function compareRunAmounts(
  baseline: RunAmounts,
  target: RunAmounts,
): {
  readonly periods: readonly (AmountDifference & {
    readonly periodId: string
    readonly label: string
  })[]
  readonly cumulative: AmountDifference
} {
  const targets = new Map(target.periods.map((period) => [period.periodId, period.amount]))
  return {
    periods: baseline.periods.flatMap((period) => {
      const amount = targets.get(period.periodId)
      return amount === undefined
        ? []
        : [{ periodId: period.periodId, label: period.label, ...difference(period.amount, amount) }]
    }),
    cumulative: difference(baseline.cumulative, target.cumulative),
  }
}

export interface WorkloadAmount {
  readonly workloadId: string
  /** 업무에 적용한 대안이다. 대안을 찾지 못하면 null이다. */
  readonly optionId: string | null
  readonly amount: CostValue | null
}

export type WorkloadComparisonStatus = 'compared' | 'option_missing' | 'not_estimated'

export interface WorkloadAmountDifference {
  readonly workloadId: string
  readonly baselineOptionId: string | null
  readonly targetOptionId: string | null
  readonly status: WorkloadComparisonStatus
  /** 차이다. 대안이 없으면 null이고, 미산정이면 미산정 값이다. */
  readonly difference: CostValue | null
}

/**
 * 업무별 금액을 비교한다. 어느 한쪽의 대안이나 금액이 없으면 option_missing이고, 금액이 미산정이면 not_estimated다.
 * 대안 누락과 미산정은 0으로 바꾸지 않는다.
 */
export function compareWorkloadAmounts(
  baseline: readonly WorkloadAmount[],
  target: readonly WorkloadAmount[],
): WorkloadAmountDifference[] {
  const targets = new Map(target.map((row) => [row.workloadId, row]))
  return baseline.map((row) => {
    const other = targets.get(row.workloadId)
    const base = {
      workloadId: row.workloadId,
      baselineOptionId: row.optionId,
      targetOptionId: other?.optionId ?? null,
    }
    if (
      row.optionId === null ||
      row.amount === null ||
      other?.optionId == null ||
      other.amount === null
    )
      return { ...base, status: 'option_missing', difference: null }
    const compared = compareWithBaseline(other.amount, row.amount)
    return {
      ...base,
      status: compared.difference.status === 'calculated' ? 'compared' : 'not_estimated',
      difference: compared.difference,
    }
  })
}
