import type { Clock } from '@/application/ports/clock'
import { decisionComparisonGraphs } from '../mappers/decision-comparison-graphs'
import type { EnterpriseDecisions } from './decisions'
import type { HydrateDecisionServiceQuality } from './hydrate-decision-service-quality'

export async function readDecisionComparisonGraphs(
  decisions: Pick<EnterpriseDecisions, 'readWorkflowEvaluation'>,
  context: Parameters<EnterpriseDecisions['readWorkflowEvaluation']>[0],
  input: Parameters<EnterpriseDecisions['readWorkflowEvaluation']>[1],
  clock: Clock,
  qualityReader?: Pick<HydrateDecisionServiceQuality, 'executeAll'>,
) {
  const record = await decisions.readWorkflowEvaluation(context, input, clock)
  const qualities = qualityReader ? await qualityReader.executeAll(context, input) : []
  return decisionComparisonGraphs(record, qualities)
}
