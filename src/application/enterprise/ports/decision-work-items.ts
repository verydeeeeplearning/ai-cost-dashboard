import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  DecisionWorkflowIdentity,
  LegacyDecisionWorkflowRevision,
} from '@/domain/enterprise/decision-workflow'
import type { DecisionWorkAssigneeOptions } from '../dtos/decision-work-items'
export interface DecisionWorkItemReader {
  prepareListReferences?(
    scope: EnterpriseScope,
    revisions: readonly Extract<LegacyDecisionWorkflowRevision, { kind: 'work_item' }>[],
  ): Promise<void>
  getCommand(
    scope: EnterpriseScope,
    workItemId: string,
    commandId: string,
  ): Promise<{ commandHash: string; workflowRevisionId: string } | null>
  scan(scope: EnterpriseScope): Promise<
    readonly {
      identity: DecisionWorkflowIdentity
      revision: Extract<LegacyDecisionWorkflowRevision, { kind: 'work_item' }>
    }[]
  >
  assignees(scope: EnterpriseScope): Promise<DecisionWorkAssigneeOptions>
  requireActiveAssignee(scope: EnterpriseScope, userId: string, ownerRole?: string): Promise<void>
}

export interface DecisionWorkItemStore extends DecisionWorkItemReader {
  lockAssignmentUsers(scope: EnterpriseScope, userIds: readonly string[]): Promise<void>
  saveCommand(
    scope: EnterpriseScope,
    input: {
      workItemId: string
      commandId: string
      commandHash: string
      workflowRevisionId: string
      actorId: string
      createdAt: string
    },
  ): Promise<void>
}
