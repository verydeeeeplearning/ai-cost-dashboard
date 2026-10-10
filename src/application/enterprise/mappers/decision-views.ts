import { InvalidInputError } from '@/domain/errors/domain-error'
import type { AlternativeRevision } from '@/domain/enterprise/alternative'
import { assertEnterpriseCostValue } from '@/domain/enterprise/alternative'
import {
  assertSameEnterpriseScope,
  type EnterpriseRecognitionBasis,
} from '@/domain/enterprise/context'
import type { DecisionCaseRevision } from '@/domain/enterprise/decision-case'
import type { DecisionAlternativeResult } from '@/domain/enterprise/decision-evaluation'
import type { TcaRecognitionBasis } from '@/domain/tca/cost-boundary-revision'
import type { CostValue } from '@/domain/value-objects/cost-value'
import type {
  DecisionAlternativeViewDto,
  DecisionComparisonScopeDto,
  DecisionMetricDto,
  DecisionMetricProvenance,
} from '../dtos/decision-views'

export function tcaRecognitionBasis(basis: EnterpriseRecognitionBasis): TcaRecognitionBasis | null {
  return basis === 'cash' ? 'nominal_cash' : basis === 'period_cost' ? 'period_cost' : null
}

export function decisionComparisonScope(
  fixedCase: DecisionCaseRevision,
  baseline: AlternativeRevision,
): DecisionComparisonScopeDto {
  assertSameEnterpriseScope(fixedCase, baseline)
  if (
    baseline.caseRevisionId.toLowerCase() !== fixedCase.id.toLowerCase() ||
    baseline.id.toLowerCase() !== fixedCase.baselineAlternativeRevisionId?.toLowerCase()
  )
    throw new InvalidInputError('baseline', '같은 고정 안건의 기준안이 필요합니다.')
  return {
    period: { ...fixedCase.period },
    currency: fixedCase.currency,
    recognitionBasis: fixedCase.costBasis,
    quantityUnit: baseline.outcome.status === 'calculated' ? baseline.outcome.quantity.unit : null,
    populationId:
      baseline.outcome.status === 'calculated' ? baseline.outcome.quantity.populationId : null,
    outcomeDefinitionRevisionId: fixedCase.outcomeDefinitionRevisionId,
    requirementRevisionId: fixedCase.requirementRevisionId,
    costBoundaryRevisionId: fixedCase.costBoundaryRevisionId,
  }
}

/** 현재 접근 검사는 조회 유스케이스의 책임이며 저장 값과 hash를 변경하지 않습니다. */
export function decisionCostMetric(
  cost: CostValue,
  basis: Pick<DecisionComparisonScopeDto, 'currency' | 'recognitionBasis'>,
  provenance: DecisionMetricProvenance,
): Exclude<DecisionMetricDto, { readonly state: 'restricted' }> {
  assertEnterpriseCostValue(cost, basis.currency)
  const context = {
    unit: basis.currency,
    currency: basis.currency,
    recognitionBasis: basis.recognitionBasis,
    syntheticDependency:
      provenance.syntheticDependency ||
      provenance.sourceRefs.some((ref) => ref.dataType === 'synthetic_fixture'),
    sourceRefs: provenance.sourceRefs.map((ref) => ({ ...ref })),
  }
  if (cost.status === 'calculated')
    return {
      ...context,
      state: provenance.estimated ? 'estimated' : 'known',
      value: cost.value.amount.toString(),
    }
  if (cost.status === 'not_applicable')
    return { ...context, state: 'not_applicable', value: null, reasonCode: cost.reasonCode }
  return {
    ...context,
    state: 'unknown',
    value: null,
    reasonCode: cost.reasonCode,
    missingFields: [...cost.missingFields],
    ...(cost.knownPartial === undefined
      ? {}
      : { knownPartial: cost.knownPartial.amount.toString() }),
  }
}

export function decisionAlternativeView(
  result: DecisionAlternativeResult,
  basis: Pick<DecisionComparisonScopeDto, 'currency' | 'recognitionBasis' | 'quantityUnit'>,
  provenance: DecisionMetricProvenance,
): DecisionAlternativeViewDto {
  const comparable =
    result.comparability.status === 'exact' || result.comparability.status === 'assumed'
  if (result.unitCost.status === 'calculated' && basis.quantityUnit === null)
    throw new InvalidInputError('quantityUnit', '산정된 결과당 비용에는 분모 단위가 필요합니다.')
  return {
    alternativeRevisionId: result.alternativeRevisionId,
    totalCost: decisionCostMetric(result.totalCost, basis, provenance),
    unitCost: {
      ...decisionCostMetric(result.unitCost, basis, provenance),
      unit: basis.quantityUnit === null ? null : `${basis.currency}/${basis.quantityUnit}`,
    },
    comparability: { ...result.comparability, differences: [...result.comparability.differences] },
    constraintResults: result.constraintResults.map((constraint) => ({ ...constraint })),
    completeness: { ...result.completeness, missingFields: [...result.completeness.missingFields] },
    fullTcaRankingAllowed: comparable && result.claimEligibility.fullTca,
    allowedConclusions: [
      ...(comparable && result.claimEligibility.directCostComparison
        ? ['cost_comparison' as const]
        : []),
      ...(comparable && result.claimEligibility.fullTca ? ['full_tca_comparison' as const] : []),
    ],
  }
}
