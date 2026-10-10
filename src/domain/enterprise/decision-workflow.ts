import type { DecisionAnalysisJobRevision } from './analysis-job'
import type { EnterpriseScope } from './context'
import type { EnterpriseRevision } from './revision'

export const WORKFLOW_STATES = {
  work_item: ['open', 'in_progress', 'waiting', 'resolved', 'dismissed'],
  review_request: [
    'draft',
    'submitted',
    'changes_requested',
    'reviewed',
    'rejected',
    'withdrawn',
    'superseded',
  ],
  execution_plan: [
    'planned',
    'in_progress',
    'applied',
    'observing',
    'completed',
    'failed',
    'cancelled',
    'rolled_back',
  ],
  analysis_job: ['queued', 'running', 'completed', 'failed', 'cancelled'],
} as const
export type DecisionWorkflowKind = keyof typeof WORKFLOW_STATES
export const ANALYSIS_PARAMETER_AXES = [
  'none',
  'monthly_demand',
  'gpu_utilization',
  'labor_hourly_cost',
  'fx_rate',
  'electricity_multiplier',
] as const

export interface DecisionWorkflowIdentity extends EnterpriseScope {
  readonly id: string
  readonly kind: DecisionWorkflowKind
  readonly naturalKey: string
  readonly currentRevisionId: string | null
  readonly generation: number
  readonly createdBy: string
  readonly createdAt: string
  readonly updatedAt: string
}

interface WorkflowRevision extends EnterpriseScope, EnterpriseRevision {
  readonly schemaVersion: 1
  readonly caseRevisionId: string | null
  readonly evaluationRunId: string | null
  readonly decisionRecordId: string | null
  readonly syntheticDependency: boolean
}

export type LegacyDecisionWorkflowRevision = WorkflowRevision &
  (
    | {
        readonly kind: 'work_item'
        readonly fields: {
          readonly state: (typeof WORKFLOW_STATES.work_item)[number]
          readonly title: string
          readonly ownerRole: string
          readonly assigneeUserId: string | null
          readonly dueAt: string | null
          readonly deferUntil: string | null
          readonly reason: string
          readonly signalKeys: readonly string[]
        }
      }
    | {
        readonly kind: 'review_request'
        readonly fields: {
          readonly state: (typeof WORKFLOW_STATES.review_request)[number]
          readonly ownerRole: string
          readonly assigneeUserId: string | null
          readonly reason: string
          readonly supersedesRequestId: string | null
        }
      }
    | {
        readonly kind: 'execution_plan'
        readonly fields: {
          readonly state: (typeof WORKFLOW_STATES.execution_plan)[number]
          readonly ownerRole: string
          readonly assigneeUserId: string | null
          readonly plannedStart: string
          readonly plannedEnd: string
          readonly targetDescription: string
          readonly successCriteria: readonly string[]
          readonly rollbackCriteria: readonly string[]
          readonly observationRevisionIds: readonly string[]
        }
      }
    | {
        readonly kind: 'analysis_job'
        readonly fields: {
          readonly state: (typeof WORKFLOW_STATES.analysis_job)[number]
          readonly analysisKind: 'decision' | 'sensitivity'
          readonly inputManifestHash: string
          readonly engineVersion: string
          readonly policyVersion: string
          readonly parameters: {
            readonly axis: (typeof ANALYSIS_PARAMETER_AXES)[number]
            readonly values: readonly string[]
          }
          readonly attempt: number
          readonly leaseOwner: string | null
          readonly leaseUntil: string | null
          readonly leaseGeneration: number
          readonly errorCode: string | null
        }
      }
  )

export type DecisionWorkflowRevision = LegacyDecisionWorkflowRevision | DecisionAnalysisJobRevision
