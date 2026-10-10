import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  DecisionAnalysisJobRevision,
  DecisionAnalysisKind,
} from '@/domain/enterprise/analysis-job'
import type { DecisionAnalysisJobResult } from '../dtos/decision-analysis-jobs'

export interface DecisionAnalysisJobReader {
  latest(
    scope: EnterpriseScope,
    input: {
      readonly caseId: string
      readonly evaluationRunId: string
      readonly analysisKind: DecisionAnalysisKind
    },
  ): Promise<string | null>
  getResult(scope: EnterpriseScope, jobId: string): Promise<DecisionAnalysisJobResult | null>
}
export interface DecisionAnalysisJobRepository extends DecisionAnalysisJobReader {
  insertResult(
    result: DecisionAnalysisJobResult,
    completedRevision: DecisionAnalysisJobRevision,
  ): Promise<void>
}
