import type { EnterprisePeriod, EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionAnalysisJobView } from './decision-analysis-jobs'

export interface DecisionAnalysisStatus {
  readonly format: 'ai-cost-dashboard/decision-analysis-status'
  readonly context: EnterpriseScope & { readonly caseId: string; readonly evaluationRunId: string }
  readonly startAvailable: { readonly cost_graphs: boolean; readonly sensitivity: boolean }
  readonly comparisonEvaluations: readonly {
    readonly id: string
    readonly createdAt: string
    readonly period: EnterprisePeriod
  }[]
  readonly jobs: {
    readonly cost_graphs: DecisionAnalysisJobView | null
    readonly sensitivity: DecisionAnalysisJobView | null
  }
}
