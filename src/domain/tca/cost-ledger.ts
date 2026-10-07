import { InvalidInputError } from '@/domain/errors/domain-error'
import { assertSameEnterpriseScope, type EnterpriseScope } from '@/domain/enterprise/context'
import { assertEnterpriseRevision, type EnterpriseRevision } from '@/domain/enterprise/revision'
import {
  notApplicableCost,
  sumCosts,
  unknownCost,
  type CostValue,
} from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import {
  assertCostBoundaryRevision,
  TCA_CATEGORIES,
  type CostBoundaryRevision,
} from './cost-boundary-revision'
import { assertCostLineRevision, type CostLineRevision } from './cost-line'
import { costInclusionGraph } from './inclusion-graph'
import { applyCostLinePolicies } from './recognition'
import { recognizeDecompositions } from './decomposition'
import {
  decimalRational,
  multiplyRational,
  rational,
  roundRational12,
} from '@/domain/enterprise/discount-factor'

export interface CostLedgerRevision extends EnterpriseScope, EnterpriseRevision {
  readonly boundaryRevisionId: string
  readonly lines: readonly CostLineRevision[]
}
export interface CostLedgerEvaluation {
  readonly total: CostValue
  readonly recognitionBasis: CostBoundaryRevision['recognitionBasis']
  readonly rows: readonly {
    readonly lineRevisionId: string
    readonly sourceLineKey: string
    readonly economicEventId: string
    readonly cost: CostValue
    readonly includedInTotal: boolean
  }[]
  readonly completeness: {
    readonly status: 'complete' | 'partial'
    readonly requiredCount: number
    readonly resolvedCount: number
    readonly missingFields: readonly string[]
  }
  readonly syntheticDependency: boolean
  readonly evidenceLevels: readonly CostLineRevision['evidenceLevel'][]
  readonly excludedCategories: readonly string[]
  readonly unallocated: CostValue
  readonly claimEligibility: { readonly boundaryTotal: boolean; readonly realizedSavings: false }
}

/** 기존 엔진 합계는 별도로 더하지 않는다. 채택한 고정 비용 행을 한 번씩 집계한다. */
export function evaluateCostLedger(
  boundary: CostBoundaryRevision,
  ledger: CostLedgerRevision,
): CostLedgerEvaluation {
  assertCostBoundaryRevision(boundary)
  assertEnterpriseRevision(ledger)
  assertSameEnterpriseScope(boundary, ledger)
  if (
    ledger.schemaVersion !== 1 ||
    ledger.boundaryRevisionId.toLowerCase() !== boundary.id.toLowerCase() ||
    ledger.lines.length > 10000
  )
    throw new InvalidInputError('ledger', '지원 형식과 고정 비용 경계·행 수를 확인해야 한다.')
  const sourceKeys = new Set<string>(),
    revisionIds = new Set<string>()
  const targetWorkloads = new Set(
    boundary.target.type === 'project'
      ? boundary.target.workloadIds.map((id) => id.toLowerCase())
      : [],
  )
  for (const line of ledger.lines) {
    assertCostLineRevision(line)
    assertSameEnterpriseScope(boundary, line)
    if (
      line.boundaryRevisionId.toLowerCase() !== boundary.id.toLowerCase() ||
      sourceKeys.has(line.sourceLineKey) ||
      revisionIds.has(line.id.toLowerCase())
    )
      throw new InvalidInputError(
        'sourceLineKey',
        '같은 원장의 경계·원문 행·개정은 중복 없이 연결해야 한다.',
      )
    sourceKeys.add(line.sourceLineKey)
    revisionIds.add(line.id.toLowerCase())
    if (line.quantity !== null && line.originalAmount.status === 'calculated') {
      const quantity = decimalRational(line.quantity.value),
        unit = decimalRational(line.rateUnitQuantity!)
      const computed = Money.of(
        roundRational12(
          multiplyRational(
            multiplyRational(quantity, rational(unit.denominator, unit.numerator)),
            decimalRational(line.rate!.amount),
          ),
        ),
        line.rate!.currency,
      )
      if (!computed.equals(line.originalAmount.value))
        throw new InvalidInputError(
          'originalAmount',
          '단가·사용량·단가 분모와 원금이 일치하지 않는다.',
        )
    }
    if (line.scope.kind === 'shared_pool' && boundary.allocationPolicyRevisionId === null)
      throw new InvalidInputError(
        'allocationPolicyRevisionId',
        '공유 비용에는 미배분을 포함한 명시적 배부 정책이 필요하다.',
      )
    if (
      line.scope.kind === 'direct_workload' &&
      boundary.target.type === 'project' &&
      boundary.target.workloadIds.length > 0
    ) {
      const workloadId = line.scope.projectWorkloadId.toLowerCase()
      if (!targetWorkloads.has(workloadId))
        throw new InvalidInputError('projectWorkloadId', '직접 비용 업무가 선언한 경계 밖에 있다.')
    }
  }
  const graph = costInclusionGraph(ledger.lines)
  const decomposition = recognizeDecompositions(boundary, graph)
  const categories = new Map(boundary.categoryScope.map((entry) => [entry.categoryId, entry]))
  const linesBySource = new Map(ledger.lines.map((line) => [line.sourceLineKey, line]))
  const adoptedCategories = new Set(ledger.lines.map((line) => line.categoryId))
  const events = new Set<string>()
  const recognized = new Map<string, CostValue>()
  for (const line of ledger.lines) {
    const category = categories.get(line.categoryId)
    const cost =
      category?.status === 'included'
        ? applyCostLinePolicies(
            line,
            boundary,
            decomposition.gross.get(line.entityId.toLowerCase())!,
          )
        : category?.status === 'excluded' || category?.status === 'not_applicable'
          ? notApplicableCost('CATEGORY_EXCLUDED')
          : unknownCost('CATEGORY_SCOPE_UNCONFIRMED', [`category.${line.categoryId}`])
    recognized.set(line.entityId.toLowerCase(), cost)
    if (line.inclusion === 'separate' || line.inclusion === 'unresolved') {
      const event = line.economicEventId.toLowerCase()
      if (events.has(event))
        throw new InvalidInputError(
          'economicEventId',
          '같은 경제적 사건의 추정·청구·표현을 중복 합산할 수 없다.',
        )
      events.add(event)
    }
  }
  const rows = ledger.lines.map((line) => ({
    lineRevisionId: line.id,
    sourceLineKey: line.sourceLineKey,
    economicEventId: line.economicEventId,
    cost: recognized.get(line.entityId.toLowerCase())!,
    includedInTotal:
      !['included_in_other', 'excluded'].includes(line.inclusion) &&
      !graph.decomposition.has(line.entityId.toLowerCase()),
  }))
  const missingFields: string[] = [...decomposition.missingFields]
  for (const categoryId of TCA_CATEGORIES) {
    const category = categories.get(categoryId)
    if (
      category === undefined ||
      category.status === 'unknown' ||
      (category.status === 'included' && !adoptedCategories.has(categoryId))
    )
      missingFields.push(`category.${categoryId}`)
  }
  for (const expected of boundary.expectedInputs) {
    const line = linesBySource.get(expected.key)
    if (line !== undefined && line.categoryId !== expected.categoryId)
      throw new InvalidInputError('expectedInputs', '선언한 입력과 원장 행의 분류가 다르다.')
  }
  const required = boundary.expectedInputs.filter((input) => input.required)
  let resolvedCount = 0
  for (const expected of required) {
    const line = linesBySource.get(expected.key)
    if (!line) {
      missingFields.push(expected.key)
      continue
    }
    if (line.categoryId !== expected.categoryId)
      throw new InvalidInputError('expectedInputs', '필수 입력과 원장 행의 분류가 다르다.')
    const cost = recognized.get(line.entityId.toLowerCase())!
    if (cost.status === 'unknown') missingFields.push(...cost.missingFields, expected.key)
    else resolvedCount++
  }
  let total = sumCosts(rows.filter((row) => row.includedInTotal).map((row) => row.cost))
  if (missingFields.length > 0 && total.status !== 'unknown')
    total = unknownCost(
      'LEDGER_INPUTS_MISSING',
      [...new Set(missingFields)],
      total.status === 'calculated' ? total.value : undefined,
    )
  if (total.status === 'unknown') missingFields.push(...total.missingFields)
  const unallocated = sumCosts(
    rows
      .filter(
        (row, index) => row.includedInTotal && ledger.lines[index]!.scope.kind === 'unallocated',
      )
      .map((row) => row.cost),
  )
  return {
    total,
    recognitionBasis: boundary.recognitionBasis,
    rows,
    completeness: {
      status: missingFields.length === 0 ? 'complete' : 'partial',
      requiredCount: required.length,
      resolvedCount,
      missingFields: [...new Set(missingFields)],
    },
    syntheticDependency: ledger.lines.some((line) => line.provenance.syntheticDependency),
    evidenceLevels: [...new Set(ledger.lines.map((line) => line.evidenceLevel))],
    excludedCategories: boundary.categoryScope
      .filter((entry) => entry.status === 'excluded')
      .map((entry) => entry.categoryId),
    unallocated,
    claimEligibility: {
      boundaryTotal: total.status === 'calculated' && missingFields.length === 0,
      realizedSavings: false,
    },
  }
}
