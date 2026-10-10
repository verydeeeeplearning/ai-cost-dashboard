import type { Clock } from '@/application/ports/clock'
import { decisionComparisonGraphs } from '../mappers/decision-comparison-graphs'
import type { EnterpriseDecisions } from './decisions'

export async function readDecisionComparisonGraphs(
  decisions: Pick<EnterpriseDecisions, 'readWorkflowEvaluation'>,
  context: Parameters<EnterpriseDecisions['readWorkflowEvaluation']>[0],
  input: Parameters<EnterpriseDecisions['readWorkflowEvaluation']>[1],
  clock: Clock,
) {
  return decisionComparisonGraphs(await decisions.readWorkflowEvaluation(context, input, clock))
}
