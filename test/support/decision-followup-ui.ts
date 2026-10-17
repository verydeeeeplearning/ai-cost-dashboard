import { decisionReviewUiFixture } from './decision-review-ui'
import type { DecisionFollowupView } from '@/application/enterprise/dtos/decision-followup'

export async function decisionFollowupUiFixture(): Promise<DecisionFollowupView> {
  const review = await decisionReviewUiFixture()
  return {
    organizationId: review.organizationId,
    dataMode: review.dataMode,
    caseId: review.caseId,
    caseRevision: review.caseRevision,
    selection: {
      organizationId: review.organizationId,
      dataMode: review.dataMode,
      id: review.evaluation.id,
      caseRevisionId: review.caseRevision.id,
      evaluationRunId: review.evaluation.id,
      selectionType: 'select',
      selectedAlternativeRevisionId: review.alternatives[0]!.id,
      conditions: [],
      reason: '고정 합성 선택',
      recordedAt: review.evaluation.createdAt,
      recordedBy: review.caseRevision.createdBy,
      supersedesRecordId: null,
    },
    evaluationFingerprint: review.evaluation.document.fingerprint,
    syntheticSyncProfileKey: null,
    usagePlanBasis: null,
    investments: [],
    executionPlans: [],
    comparisons: { selected: null, candidates: [] },
    currentRestrictions: [],
    valueAttributions: [],
    followup: { items: [], complete: true },
    syntheticDependency: true,
  }
}
