import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  DecisionAnalysisJobRevision,
  DecisionAnalysisKind,
} from '@/domain/enterprise/analysis-job'
import type { DecisionAnalysisJobResult } from '../dtos/decision-analysis-jobs'

export interface DecisionAnalysisJobReader {
  /** 조직/demo 안에서 현재 로그인 요청자가 접수한 due 작업만 발견합니다. 점유는 기존 run이 수행합니다. */
  listRunnable(
    scope: EnterpriseScope,
    input: {
      readonly requestedBy: string
      readonly at: string
      readonly limit: number
      readonly afterJobId?: string
    },
  ): Promise<readonly string[]>
  latest(
    scope: EnterpriseScope,
    input: {
      readonly caseId: string
      readonly evaluationRunId: string | null
      readonly analysisKind: DecisionAnalysisKind
      readonly caseRevisionId?: string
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
