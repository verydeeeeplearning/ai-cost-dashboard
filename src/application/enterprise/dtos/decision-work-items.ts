import type {
  DecisionWorkItemCommand,
  DecisionWorkItemState,
} from '@/domain/enterprise/decision-work-item'
import type { OrganizationRole } from '@/domain/platform/access/roles'
import type { EnterpriseScope } from '@/domain/enterprise/context'
export interface DecisionWorkItemDto {
  readonly workItemId: string
  readonly revisionId: string
  readonly generation: number
  readonly state: DecisionWorkItemState
  readonly title: string
  readonly ownerRole: string
  readonly assigneeUserId: string | null
  readonly assignmentStatus: 'assigned' | 'role_unassigned' | 'assignee_inactive'
  readonly dueAt: string | null
  readonly deferUntil: string | null
  readonly reason: string
  readonly serviceId: string | null
  readonly targetRevisionId: string | null
  readonly occurrence: {
    readonly status: 'active' | 'deferred' | 'cleared'
    readonly occurrence: number
    readonly match: 'matched' | 'not_matched' | 'undetermined'
    readonly severity: 'minor' | 'major'
  } | null
  readonly sources: readonly {
    readonly revisionId: string
    readonly entityId: string
    readonly newEvaluationRunId: string | null
  }[]
  readonly sourcesVisibility: 'complete' | 'partial' | 'restricted'
  readonly priority: {
    readonly tier: number
    readonly reasonCodes: readonly string[]
    readonly impact: null
  }
  readonly syntheticDependency: boolean
  readonly canManage: boolean
  readonly managementKind?: 'work_item' | 'review_request'
}
export interface DecisionWorkAssigneeOptions {
  readonly users: readonly {
    readonly userId: string
    readonly displayName: string
    readonly roles: readonly OrganizationRole[]
  }[]
  readonly roles: readonly string[]
}
export type DecisionWorkItemFilter = 'all' | 'mine' | 'unassigned' | 'overdue'
export interface DecisionWorkItemListDto {
  readonly items: readonly DecisionWorkItemDto[]
  readonly nextCursor: string | null
  readonly asOf: string
  readonly fingerprint: string
  readonly assigneeOptions: DecisionWorkAssigneeOptions
  readonly summary: {
    readonly scope: 'authorized_work_items'
    readonly all: number
    readonly mine: number
    readonly unassigned: number
    readonly overdue: number
  }
  readonly coverage: {
    readonly scope: 'authorized_work_items'
    readonly complete: boolean
    readonly maximumScanned: number
  }
}
export interface ManageDecisionWorkItemInput {
  readonly scope: EnterpriseScope
  readonly workItemId: string
  readonly expectedRevisionId: string
  readonly expectedGeneration: number
  readonly command: DecisionWorkItemCommand
  readonly reason: string
  readonly commandId: string
}
