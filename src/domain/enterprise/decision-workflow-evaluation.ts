import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import { unknownCost } from '@/domain/value-objects/cost-value'
import {
  assertCostBoundaryRevision,
  TCA_CATEGORIES,
  type CostBoundaryRevision,
} from '@/domain/tca/cost-boundary-revision'
import type { CostLedgerEvaluation } from '@/domain/tca/cost-ledger'
import { assertSameEnterpriseScope } from './context'
import {
  assertEnterpriseCostValue,
  sameEnterprisePeriod,
  type AlternativeRevision,
  type OutcomeDenominator,
} from './alternative'
import type { DecisionCaseRevision } from './decision-case'
import { evaluateDecisionCase, type DecisionAlternativeResult } from './decision-evaluation'

export const DECISION_WORKFLOW_ENGINE_VERSION = 'decision-workflow/1'
export interface DecisionTcaCost {
  readonly alternativeRevisionId: string
  readonly boundary: CostBoundaryRevision
  readonly result: CostLedgerEvaluation
  readonly outcome: OutcomeDenominator
}
const basisOf = (cost: DecisionTcaCost) =>
  cost.boundary.recognitionBasis === 'nominal_cash' ? 'cash' : 'period_cost'
const same = (a: string | null, b: string | null) => a?.toLowerCase() === b?.toLowerCase()
function scopeKey(boundary: CostBoundaryRevision) {
  return JSON.stringify({
    taxonomy: boundary.taxonomyVersion,
    tax: boundary.taxPolicy,
    fx: boundary.fxPolicyRevisionId,
    allocation: boundary.allocationPolicyRevisionId,
    categories: TCA_CATEGORIES.map((id) => [
      id,
      boundary.categoryScope.find((c) => c.categoryId === id)?.status ?? 'unknown',
    ]),
  })
}
function coverage(cost: DecisionTcaCost | undefined): AlternativeRevision['costCoverage'] {
  if (
    !cost ||
    TCA_CATEGORIES.some((id) => {
      const category = cost.boundary.categoryScope.find((c) => c.categoryId === id)
      return !category || category.status === 'unknown'
    })
  )
    return 'unknown'
  return cost.result.excludedCategories.length > 0 ? 'direct_only' : 'full_tca'
}

/** 저장 TCA의 검증·현재 접근은 호출자가 담당합니다. 구형 평가 입력과 결과는 변경하지 않습니다. */
export function evaluateDecisionWorkflow(input: {
  readonly caseRevision: DecisionCaseRevision
  readonly alternatives: readonly AlternativeRevision[]
  readonly costs: readonly DecisionTcaCost[]
}) {
  const { caseRevision, alternatives, costs } = input
  const original = evaluateDecisionCase(caseRevision, alternatives)
  const byAlternative = new Map<string, DecisionTcaCost[]>()
  for (const cost of costs) {
    const alternative = alternatives.find((a) => same(a.id, cost.alternativeRevisionId))
    const boundary = cost.boundary
    assertCostBoundaryRevision(boundary)
    assertSameEnterpriseScope(caseRevision, boundary)
    if (
      !alternative ||
      boundary.target.type !== 'service' ||
      !sameEnterprisePeriod(caseRevision.period, boundary.period) ||
      !sameEnterprisePeriod(alternative.period, boundary.period) ||
      boundary.reportingCurrency !== caseRevision.currency ||
      cost.result.recognitionBasis !== boundary.recognitionBasis ||
      caseRevision.targets.length !== 1 ||
      !caseRevision.targets.some(
        (target) =>
          target.type === 'service' &&
          boundary.target.type === 'service' &&
          same(target.serviceId, boundary.target.serviceId) &&
          same(target.serviceRevisionId, boundary.target.serviceRevisionId),
      )
    )
      throw new InvalidInputError('costs', '같은 업무·개정·기간·통화의 고정 TCA가 필요합니다.')
    assertEnterpriseCostValue(cost.result.total, caseRevision.currency)
    const entries = byAlternative.get(alternative.id) ?? []
    if (entries.some((v) => basisOf(v) === basisOf(cost)))
      throw new InvalidInputError('costs', '대안별 인식 기준은 한 번만 연결합니다.')
    entries.push(cost)
    byAlternative.set(alternative.id, entries)
  }
  const selected = (id: string) =>
    byAlternative.get(id)?.find((v) => basisOf(v) === caseRevision.costBasis)
  const baseline = selected(caseRevision.baselineAlternativeRevisionId!)
  const resolved = alternatives.map((alternative): AlternativeRevision => {
    const entries = byAlternative.get(alternative.id) ?? [],
      cost = selected(alternative.id)
    const outcome = cost?.outcome
    const compatibleOutcome =
      outcome?.status !== 'calculated' ||
      same(outcome.definitionRevisionId, caseRevision.outcomeDefinitionRevisionId)
    const humanValues = alternative.components.map((c) => c.humanMinutes)
    return {
      ...alternative,
      syntheticDependency:
        alternative.syntheticDependency || entries.some((v) => v.result.syntheticDependency),
      costCoverage: coverage(cost),
      missingCostFields: cost ? cost.result.completeness.missingFields : ['tcaEvaluation'],
      outcome:
        outcome && compatibleOutcome
          ? outcome
          : { status: 'unknown', reasonCode: 'TCA_OUTCOME_UNCONFIRMED' },
      components: [
        {
          id: alternative.id,
          target: caseRevision.targets[0] ?? null,
          execution: null,
          period: alternative.period,
          appliedEffectRefs: [],
          humanMinutes:
            humanValues.length === 0 || humanValues.some((v) => v === null)
              ? null
              : humanValues
                  .reduce((sum, value) => sum.plus(Decimal.parse(value!)), Decimal.ZERO)
                  .toString(),
          costLines: entries.map((entry) => ({
            id: entry.boundary.id,
            economicEventId: entry.boundary.entityId,
            sourceLineKey: `tca:${entry.boundary.id}`,
            recognitionBasis: basisOf(entry),
            period: entry.boundary.period,
            inclusion: 'included',
            exclusionReason: null,
            includedInEconomicEventId: null,
            cost: entry.result.total,
            provenance: {
              sourceKind: 'user_assumption',
              syntheticDependency: entry.result.syntheticDependency,
            },
          })),
        },
      ],
    }
  })
  const evaluated = evaluateDecisionCase(
    {
      ...caseRevision,
      costBoundaryRevisionId: baseline?.boundary.id ?? caseRevision.costBoundaryRevisionId,
    },
    resolved,
  )
  const alternativeResults = evaluated.alternativeResults.map(
    (result): DecisionAlternativeResult => {
      const cost = selected(result.alternativeRevisionId)
      const differences = [...result.comparability.differences]
      if (cost && baseline && scopeKey(cost.boundary) !== scopeKey(baseline.boundary))
        differences.push('TCA_BOUNDARY_SCOPE_DIFFERENT')
      if (
        cost?.outcome.status === 'calculated' &&
        baseline?.outcome.status === 'calculated' &&
        Decimal.parse(cost.outcome.quantity.value).compare(
          Decimal.parse(baseline.outcome.quantity.value),
        ) !== 0
      )
        differences.push('DENOMINATOR_QUANTITY_DIFFERENT')
      const comparable =
        differences.length === 0 && ['exact', 'assumed'].includes(result.comparability.status)
      const fullTca =
        result.claimEligibility.fullTca &&
        caseRevision.costBasis === 'period_cost' &&
        comparable &&
        result.unitCost.status === 'calculated' &&
        result.constraintResults.every((c) => !c.required || c.status === 'satisfied')
      return {
        ...result,
        comparability:
          differences.length > 0 ? { status: 'different', differences } : result.comparability,
        unitCost: fullTca
          ? result.unitCost
          : unknownCost('FULL_TCA_COMPARISON_UNCONFIRMED', ['fullTca']),
        claimEligibility: {
          directCostComparison: result.claimEligibility.directCostComparison && comparable,
          fullTca,
          realizedRoi: false,
        },
      }
    },
  )
  let fullTcaRanking: string[][] | null = null
  if (
    alternativeResults.length >= 2 &&
    alternativeResults.every(
      (r) => r.claimEligibility.fullTca && r.totalCost.status === 'calculated',
    )
  ) {
    const ranked = [...alternativeResults].sort((a, b) =>
      a.totalCost.status === 'calculated' && b.totalCost.status === 'calculated'
        ? a.totalCost.value.amount.compare(b.totalCost.value.amount)
        : 0,
    )
    fullTcaRanking = []
    for (const [index, row] of ranked.entries()) {
      const previous = ranked[index - 1]
      if (
        previous?.totalCost.status === 'calculated' &&
        row.totalCost.status === 'calculated' &&
        previous.totalCost.value.equals(row.totalCost.value)
      )
        fullTcaRanking.at(-1)!.push(row.alternativeRevisionId)
      else fullTcaRanking.push([row.alternativeRevisionId])
    }
  }
  return {
    ...evaluated,
    inputManifest: original.inputManifest,
    alternativeResults,
    fullTcaRanking,
    selectionRecommended: false as const,
  }
}
