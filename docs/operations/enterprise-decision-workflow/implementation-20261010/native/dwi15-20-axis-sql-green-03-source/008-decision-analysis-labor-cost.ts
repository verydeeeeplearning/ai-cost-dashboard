import type { DecisionAnalysisLaborBasis } from './decision-analysis-labor'
import type { EnterprisePeriod } from './context'
import { calculateLaborCostReference } from './labor-cost-reference'
import { unknownCost } from '@/domain/value-objects/cost-value'

/** 표시용 시간당 단가를 다시 곱하지 않고 원래 임금·시간 분모로 최종 비용을 계산합니다. */
export function decisionAnalysisLaborCost(
  basis: Pick<DecisionAnalysisLaborBasis, 'selection' | 'reference' | 'pinHash'>,
  period: EnterprisePeriod,
  minutes: string,
  syntheticDependency: boolean,
) {
  const cost = calculateLaborCostReference({
    roleId: basis.selection.roleId,
    period,
    minutes,
    timeBasis: basis.selection.timeBasis,
    population: basis.selection.population,
    syntheticDependency,
    reference: basis.reference,
    selectionPolicy: {
      id: `public-labor-model:${basis.selection.alternativeRevisionId}`,
      contentHash: basis.pinHash,
      sourceRef: basis.reference.sourceRef,
      reason: basis.selection.reason,
    },
    burdenPolicy: null,
    timeConversion: null,
  }).cost.base
  return cost.status === 'unknown' && cost.reasonCode === 'EMPLOYER_BURDEN_UNCONFIRMED'
    ? unknownCost(cost.reasonCode, ['employerBurden'], cost.knownPartial)
    : cost
}
