import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionReviewState } from '@/domain/enterprise/decision-review-request'
import type { DecisionWorkAssigneeOptions } from './decision-work-items'
export interface DecisionReviewRequestDto extends EnterpriseScope {
  readonly evaluationContractVersion?: 'token-supply-chain/1'
  readonly requestId: string
  readonly revisionId: string
  readonly generation: number
  readonly caseId: string
  readonly caseRevisionId: string
  readonly evaluationRunId: string
  readonly evaluationFingerprint: string
  readonly state: DecisionReviewState
  readonly ownerRole: string
  readonly assigneeUserId: string | null
  readonly reason: string
  readonly supersedesRequestId: string | null
  readonly workItemId: string | null
  readonly syntheticDependency: boolean
  readonly reviewedMeans: 'review_only'
  readonly availableTransitions: readonly DecisionReviewState[]
  readonly canAssign: boolean
  readonly nextActionOwner: {
    readonly kind: 'author' | 'reviewer' | 'none'
    readonly userId: string | null
    readonly role: string | null
  }
  readonly supersededRequestExpectedHead: {
    readonly revisionId: string
    readonly generation: number
  } | null
}
export interface CreateDecisionReviewInput {
  readonly contractVersion?: 'token-supply-chain/1'
  readonly scope: EnterpriseScope
  readonly caseId: string
  readonly evaluationRunId: string
  readonly evaluationFingerprint: string
  readonly ownerRole: 'editor' | 'admin'
  readonly assigneeUserId: string | null
  readonly reason: string
  readonly initialState: 'draft' | 'submitted'
  readonly supersedes: {
    readonly requestId: string
    readonly expectedRevisionId: string
    readonly expectedGeneration: number
  } | null
}
export interface TransitionDecisionReviewInput {
  readonly contractVersion?: 'token-supply-chain/1'
  readonly scope: EnterpriseScope
  readonly caseId: string
  readonly requestId: string
  readonly expectedRevisionId: string
  readonly expectedGeneration: number
  readonly state: Exclude<DecisionReviewState, 'draft' | 'superseded'>
  readonly reason: string
  readonly supersededRequestExpectedHead: {
    readonly revisionId: string
    readonly generation: number
  } | null
}
export interface DecisionReviewRequestView {
  readonly item: DecisionReviewRequestDto
  readonly assigneeOptions: DecisionWorkAssigneeOptions
}
export interface DecisionReviewRequestList extends EnterpriseScope {
  readonly evaluationContractVersion?: 'token-supply-chain/1'
  readonly canCreateReasonCode?: string | null
  readonly caseId: string
  readonly evaluationRunId: string | null
  readonly evaluationFingerprint: string | null
  readonly caseRevisionId: string | null
  readonly canCreate: boolean
  readonly items: readonly DecisionReviewRequestDto[]
  readonly reviewerOptions: DecisionWorkAssigneeOptions
  readonly reviewedMeans: 'review_only'
}
export interface AssignDecisionReviewInput {
  readonly contractVersion?: 'token-supply-chain/1'
  readonly scope: EnterpriseScope
  readonly caseId: string
  readonly requestId: string
  readonly expectedRevisionId: string
  readonly expectedGeneration: number
  readonly ownerRole: 'editor' | 'admin'
  readonly assigneeUserId: string | null
  readonly reason: string
}
