import type { EnterpriseScope } from './context'
import type { EnterpriseRevision } from './revision'

export const ANALYSIS_JOB_POLICY = 'decision-analysis-jobs/1' as const
export const ANALYSIS_JOB_MAX_ATTEMPTS = 3
export const ANALYSIS_JOB_LEASE_MS = 30_000
export const ANALYSIS_JOB_STATES = [
  'queued',
  'running',
  'completed',
  'failed',
  'cancelled',
] as const
export type DecisionAnalysisKind = 'cost_graphs' | 'sensitivity'
export interface DecisionAnalysisParameters {
  readonly axis: 'none' | 'monthly_demand'
  readonly values: readonly string[]
  readonly searchResolution: string | null
}
/** 참조와 허용 시나리오만 저장하며 원천 금액·URL·사용자 지정 엔진을 받지 않습니다. */
export interface DecisionAnalysisFixedInput extends EnterpriseScope {
  readonly caseId: string
  readonly caseRevisionId: string
  readonly evaluationRunId: string
  readonly evaluationFingerprint: string
  readonly comparisonEvaluationRunId: string | null
  readonly comparisonEvaluationFingerprint: string | null
  readonly sourceManifestHash: string
  readonly engineArtifactHash: string
  readonly engineVersion: string
  readonly policyVersion: string
  readonly analysisKind: DecisionAnalysisKind
  readonly parameters: DecisionAnalysisParameters
}
export interface DecisionAnalysisJobRevision extends EnterpriseScope, EnterpriseRevision {
  readonly schemaVersion: 2
  readonly kind: 'analysis_job'
  readonly caseRevisionId: string
  readonly evaluationRunId: string
  readonly decisionRecordId: null
  readonly syntheticDependency: boolean
  readonly fields: {
    readonly state: (typeof ANALYSIS_JOB_STATES)[number]
    readonly commandId: string
    readonly requestedBy: string
    readonly requestHash: string
    readonly inputHash: string
    readonly input: DecisionAnalysisFixedInput
    readonly jobPolicyVersion: typeof ANALYSIS_JOB_POLICY
    readonly attempt: number
    readonly maxAttempts: typeof ANALYSIS_JOB_MAX_ATTEMPTS
    readonly availableAt: string
    readonly leaseOwner: string | null
    readonly leaseUntil: string | null
    readonly leaseGeneration: number
    readonly errorCode: string | null
    readonly completionLeaseOwner: string | null
    readonly resultRef: { readonly id: string; readonly payloadHash: string } | null
  }
}
export function analysisJobRetryAt(at: string, attempt: number): string {
  return new Date(Date.parse(at) + Math.min(30_000, 1_000 * 2 ** (attempt - 1))).toISOString()
}
