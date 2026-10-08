import type { DecisionBaselineReadinessInput } from '@/domain/enterprise/decision-readiness'

/** 합성 개정 ID이며 실제 고객의 저장·선택을 뜻하지 않는다. */
export const READINESS_BASELINE_ID = '00000000-0000-4000-8000-0000000000a1'
export const READINESS_CANDIDATE_ID = '00000000-0000-4000-8000-0000000000b2'
export function readinessDraft(
  baselineAlternativeRevisionId: string | null = null,
): DecisionBaselineReadinessInput {
  return {
    baselineAlternativeRevisionId,
    alternativeRevisionIds: [READINESS_BASELINE_ID, READINESS_CANDIDATE_ID],
  }
}
