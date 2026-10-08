import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  assertActualBasis,
  compareActualCost,
  sameActualBasis,
  type ActualCostBasis,
} from './actuals-comparison'
import { billingCostObservation } from './billing-observation-adapter'
import {
  assertEnterpriseUuid,
  parseEnterpriseDecimal,
  type EnterpriseScope,
  type EnterprisePeriod,
} from './context'
import type {
  ActualComponent,
  ActualCostKind,
  ActualRecordFields,
} from '@/domain/platform/billing/actual-record'

/** 원열과 분리해 고정하는 비용·업무 정의 범위다. 세금·credit 포함 정책은 비교안에도 같아야 한다. */
export interface BillingComparisonBasis extends ActualCostBasis {
  readonly boundaryRevisionId: string
  readonly definitionRevisionId: string
  readonly components: readonly ActualComponent[]
}
export interface BillingScopePlan extends BillingComparisonBasis {
  readonly amount: string | null
  readonly complete: boolean
}
export interface BillingScopeMapping extends Omit<
  BillingComparisonBasis,
  'period' | 'currency' | 'components'
> {
  readonly mappingRevisionId: string
  readonly economicEventId: string
  readonly complete: boolean
}
export interface BillingOriginalRecord extends ActualRecordFields {
  readonly sourceRecordId?: string
  readonly externalProjectId?: string | null
  readonly workspaceId?: string | null
  readonly modelId?: string | null
  readonly dimension?: string | null
  readonly taxIncluded?: boolean | null
  readonly creditsIncluded?: boolean | null
  readonly finalized?: boolean | null
  readonly note?: string | null
}
export interface BillingScopeRecord {
  readonly recordId: string
  readonly importId: string
  readonly sourceHash: string
  readonly parserVersion: string
  readonly original: BillingOriginalRecord
  readonly mapping: BillingScopeMapping | null
}
export interface BillingOutcomeScope extends EnterpriseScope {
  readonly serviceId: string
  readonly period: EnterprisePeriod
  readonly boundaryRevisionId: string
  readonly definitionRevisionId: string
  readonly complete: boolean
}
export interface BillingScopeValue extends BillingComparisonBasis {
  readonly revisionId: string
  readonly state: 'draft' | 'evidence_attached' | 'reviewed' | 'finance_confirmed' | 'rejected'
  readonly syntheticDependency: boolean
}
export const BILLING_VARIANCE_ORDER = [
  'scope',
  'demand',
  'model_mix',
  'price',
  'operations',
  'fx',
  'tax_credits',
] as const
export type BillingVarianceFactor = (typeof BILLING_VARIANCE_ORDER)[number]
export interface BillingCounterfactual {
  readonly reproduced: BillingScopePlan | null
  /** 각 결과는 이전 결과에 해당 요인만 적용한 동일 엔진의 고정 재계산이다. */
  readonly steps: readonly {
    readonly factor: BillingVarianceFactor
    readonly result: BillingScopePlan | null
  }[]
}
function assertBasis(basis: BillingComparisonBasis): void {
  assertActualBasis(basis)
  assertEnterpriseUuid(basis.boundaryRevisionId, 'boundaryRevisionId')
  assertEnterpriseUuid(basis.definitionRevisionId, 'definitionRevisionId')
  if (
    !basis.components.length ||
    new Set(basis.components).size !== basis.components.length ||
    basis.components.some((c) => !['charge', 'tax', 'credit', 'refund'].includes(c))
  )
    throw new InvalidInputError('components', '중복 없는 청구 구성 요소 정책이 필요하다.')
}
function sameComponents(a: readonly ActualComponent[], b: readonly ActualComponent[]): boolean {
  return a.length === b.length && a.every((c) => b.includes(c))
}
export function sameBillingComparisonBasis(
  a: BillingComparisonBasis,
  b: BillingComparisonBasis,
): boolean {
  return (
    sameActualBasis(a, b) &&
    a.boundaryRevisionId === b.boundaryRevisionId &&
    a.definitionRevisionId === b.definitionRevisionId &&
    sameComponents(a.components, b.components)
  )
}
/** 청구 UTC 구간을 현지 월로 변환하거나 월 행을 임의로 일할하지 않는다. */
export function compareBillingRecords(
  plan: BillingScopePlan,
  records: readonly BillingScopeRecord[],
  costKind: ActualCostKind,
  coverageComplete: boolean,
) {
  assertBasis(plan)
  if (plan.amount !== null) parseEnterpriseDecimal(plan.amount)
  const unknown = (reasonCode: string) => ({
    status: 'unknown' as const,
    reasonCode,
    wholeTca: false as const,
  })
  if (plan.amount === null) return unknown('PLAN_COST_UNKNOWN')
  if (plan.period.timeZone !== 'UTC') return unknown('BILLING_UTC_PERIOD_REQUIRED')
  if (!coverageComplete || !plan.complete || !records.length) return unknown('INCOMPLETE_SCOPE')
  const observations = []
  const eventComponents = new Set<string>()
  const recordIds = new Set<string>()
  for (const record of records) {
    if (recordIds.has(record.recordId)) return unknown('DUPLICATE_EVENT_REPRESENTATION')
    recordIds.add(record.recordId)
    const mapping = record.mapping
    if (!mapping) return unknown('BILLING_MAPPING_MISSING')
    assertEnterpriseUuid(mapping.mappingRevisionId, 'mappingRevisionId')
    const adapted = billingCostObservation(record.original, mapping).observation
    if (!adapted) continue
    assertActualBasis(adapted)
    if (adapted.representation !== costKind) return unknown('MIXED_COST_REPRESENTATIONS')
    if (
      Date.parse(adapted.period.start) < Date.parse(plan.period.start) ||
      Date.parse(adapted.period.end) > Date.parse(plan.period.end)
    )
      return unknown('BILLING_PERIOD_NOT_CONTAINED')
    const rowBasis = {
      ...adapted,
      period: plan.period,
      boundaryRevisionId: mapping.boundaryRevisionId,
      definitionRevisionId: mapping.definitionRevisionId,
      components: plan.components,
    }
    if (!mapping.complete || !sameBillingComparisonBasis(plan, rowBasis))
      return unknown('COMPARISON_SCOPE_MISMATCH')
    if (!plan.components.includes(record.original.component as ActualComponent)) continue
    // 같은 청구 사건의 charge/tax/credit/refund를 원래 구성 요소별로 합산한다.
    const key = JSON.stringify([mapping.economicEventId, record.original.component])
    if (eventComponents.has(key)) return unknown('DUPLICATE_EVENT_REPRESENTATION')
    eventComponents.add(key)
    observations.push({ ...adapted, period: plan.period, economicEventId: key })
  }
  return compareActualCost({ ...plan, amount: plan.amount }, observations)
}
export function billingJoinedScope(
  plan: BillingScopePlan,
  outcome: BillingOutcomeScope | null,
  values: readonly BillingScopeValue[],
) {
  assertBasis(plan)
  const unknown = (reasonCode: string) => ({ status: 'unknown' as const, reasonCode })
  if (!outcome) return unknown('OUTCOME_MISSING')
  if (
    !outcome.complete ||
    outcome.organizationId !== plan.organizationId ||
    outcome.dataMode !== plan.dataMode ||
    outcome.serviceId !== plan.serviceId ||
    outcome.boundaryRevisionId !== plan.boundaryRevisionId ||
    outcome.definitionRevisionId !== plan.definitionRevisionId ||
    outcome.period.timeZone !== plan.period.timeZone ||
    Date.parse(outcome.period.start) !== Date.parse(plan.period.start) ||
    Date.parse(outcome.period.end) !== Date.parse(plan.period.end)
  )
    return unknown('COMPARISON_SCOPE_MISMATCH')
  if (!values.length || values.every((v) => v.state === 'rejected')) return unknown('VALUE_MISSING')
  for (const value of values) {
    assertBasis(value)
    if (!sameBillingComparisonBasis(plan, value)) return unknown('COMPARISON_SCOPE_MISMATCH')
  }
  return { status: 'matched' as const }
}
/** 차이 설명은 고정 순서의 재계산 차이와 잔차를 제공한다. 인과 효과와 실현 가치는 별도 증거가 필요하다. */
export function explainBillingVariance(
  plan: BillingScopePlan,
  actual: string,
  counterfactual: BillingCounterfactual,
) {
  assertBasis(plan)
  if (plan.amount === null)
    throw new InvalidInputError('plan.amount', '미확인 계획 비용은 차이 분해에 사용할 수 없습니다.')
  const delta = parseEnterpriseDecimal(actual).minus(parseEnterpriseDecimal(plan.amount))
  const contributions: { factor: BillingVarianceFactor; amount: string }[] = []
  const unknownFactors: BillingVarianceFactor[] = []
  let adjustment = Decimal.ZERO,
    known = Decimal.ZERO
  let previous = counterfactual.reproduced
  let chainValid =
    previous !== null &&
    previous.amount !== null &&
    previous.complete &&
    sameBillingComparisonBasis(plan, previous)
  const baselineReproduced = chainValid
  if (chainValid && previous && previous.amount !== null) {
    adjustment = parseEnterpriseDecimal(previous.amount).minus(parseEnterpriseDecimal(plan.amount))
    known = adjustment
  }
  let lastIndex = -1
  for (const step of counterfactual.steps) {
    const index = BILLING_VARIANCE_ORDER.indexOf(step.factor)
    if (index < 0 || index <= lastIndex)
      throw new InvalidInputError('steps', '반사실 요인은 중복 없이 고정 순서로 기록한다.')
    lastIndex = index
    if (step.result) {
      assertBasis(step.result)
      if (step.result.amount !== null) parseEnterpriseDecimal(step.result.amount)
    }
    if (
      !chainValid ||
      !step.result ||
      !step.result.complete ||
      step.result.amount === null ||
      !sameBillingComparisonBasis(plan, step.result) ||
      !previous ||
      previous.amount === null
    ) {
      unknownFactors.push(step.factor)
      chainValid = false
      continue
    }
    const amount = parseEnterpriseDecimal(step.result.amount).minus(
      parseEnterpriseDecimal(previous.amount),
    )
    contributions.push({ factor: step.factor, amount: amount.toString() })
    known = known.plus(amount)
    previous = step.result
  }
  return {
    status: 'calculated' as const,
    totalDelta: delta.toString(),
    baselineAdjustment: baselineReproduced ? adjustment.toString() : null,
    baselineReproduced,
    contributions,
    unknownFactors,
    knownContribution: known.toString(),
    residual: delta.minus(known).toString(),
    residualMeaning: 'unattributed' as const,
    causalEffect: null,
    factorOrder: BILLING_VARIANCE_ORDER,
  }
}

/** 검증된 청구 교체 사건을 기존 Observations.revise에 전달할 신호 입력이다. 과거 예산·평가 쓰기는 포함하지 않는다. */
export function billingCorrectionSignalFields(
  condition: import('./review-condition').ReviewConditionRevision,
  previousImportId: string,
  currentImportId: string,
  syntheticDependency: boolean,
) {
  assertEnterpriseUuid(previousImportId, 'previousImportId')
  assertEnterpriseUuid(currentImportId, 'currentImportId')
  if (previousImportId === currentImportId) return null
  if (condition.condition.kind !== 'evidence_event' || condition.condition.event !== 'corrected')
    throw new InvalidInputError('condition', '청구 정정 사건의 후속 조건이 필요하다.')
  return {
    recordKind: 'review_signal' as const,
    serviceId: condition.serviceId,
    conditionRevisionId: condition.id,
    targetRevisionId: condition.targetRevisionId,
    causeKey: `billing-corrected:${previousImportId}:${currentImportId}`,
    state: 'open' as const,
    newEvaluationRunId: null,
    syntheticDependency,
  }
}
