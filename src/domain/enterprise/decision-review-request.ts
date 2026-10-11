import { InvalidInputError } from '../errors/domain-error'
import type { LegacyDecisionWorkflowRevision } from './decision-workflow'
export type DecisionReviewRequestRevision = Extract<
  LegacyDecisionWorkflowRevision,
  { kind: 'review_request' }
>
export type DecisionReviewState = DecisionReviewRequestRevision['fields']['state']
export const DECISION_REVIEW_OWNER_ROLES = ['editor', 'admin'] as const
export function assertDecisionReviewTransition(
  prior: DecisionReviewState,
  next: DecisionReviewState,
  replacement = false,
) {
  const allowed: Record<DecisionReviewState, readonly DecisionReviewState[]> = {
    draft: ['submitted', 'withdrawn'],
    submitted: ['changes_requested', 'reviewed', 'rejected', 'withdrawn'],
    changes_requested: ['withdrawn', 'superseded'],
    reviewed: ['superseded'],
    rejected: ['superseded'],
    withdrawn: [],
    superseded: [],
  }
  if (!allowed[prior].includes(next) || (next === 'superseded' && !replacement))
    throw new InvalidInputError('reviewRequest', '허용된 검토 요청 전이가 아닙니다.')
}
