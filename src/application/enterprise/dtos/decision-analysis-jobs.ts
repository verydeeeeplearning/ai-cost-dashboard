import type {
  DecisionAnalysisJobRevision,
  DecisionAnalysisKind,
} from '@/domain/enterprise/analysis-job'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionCostGraphsDto } from '../decision-cost-graphs'
import type { evaluateDecisionSensitivity } from '../use-cases/evaluate-decision-sensitivity'

export type DecisionAnalysisOutput =
  | { readonly analysisKind: 'cost_graphs'; readonly document: DecisionCostGraphsDto }
  | {
      readonly analysisKind: 'sensitivity'
      readonly document: Awaited<ReturnType<typeof evaluateDecisionSensitivity>>
    }
export interface DecisionAnalysisJobResult extends EnterpriseScope {
  readonly format: 'ai-cost-dashboard/decision-analysis-job-result'
  readonly version: 1
  readonly id: string
  readonly jobId: string
  readonly inputHash: string
  readonly engineArtifactHash: string
  readonly analysisKind: DecisionAnalysisKind
  readonly output: DecisionAnalysisOutput
  readonly resultHash: string
  readonly payloadHash: string
  readonly createdBy: string
  readonly createdAt: string
}
export interface DecisionAnalysisJobView extends EnterpriseScope {
  readonly jobId: string
  readonly state: DecisionAnalysisJobRevision['fields']['state']
  readonly inputHash: string
  readonly input: DecisionAnalysisJobRevision['fields']['input']
  readonly attempt: number
  readonly maxAttempts: number
  readonly availableAt: string
  readonly leaseUntil: string | null
  readonly errorCode: string | null
  readonly result: DecisionAnalysisJobResult | null
}
