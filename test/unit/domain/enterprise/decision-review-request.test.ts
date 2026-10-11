import { describe, it, expect } from 'vitest'
import {
  assertDecisionReviewTransition,
  type DecisionReviewState,
} from '@/domain/enterprise/decision-review-request'
describe('검토 요청의 허용 전이', () => {
  it('모든 상태 쌍과 대체 권한의 허용 표를 확인합니다', () => {
    const table: Record<DecisionReviewState, readonly DecisionReviewState[]> = {
      draft: ['submitted', 'withdrawn'],
      submitted: ['changes_requested', 'reviewed', 'rejected', 'withdrawn'],
      changes_requested: ['withdrawn', 'superseded'],
      reviewed: ['superseded'],
      rejected: ['superseded'],
      withdrawn: [],
      superseded: [],
    }
    const states = Object.keys(table) as DecisionReviewState[]
    for (const prior of states)
      for (const next of states)
        for (const replacement of [false, true]) {
          const change = () => assertDecisionReviewTransition(prior, next, replacement)
          if (table[prior].includes(next) && (next !== 'superseded' || replacement))
            expect(change).not.toThrow()
          else expect(change).toThrow()
        }
  })
  it('제출과 검토는 분리하고 수정 요청 뒤 기존 평가를 다시 제출하지 않습니다', () => {
    expect(() => assertDecisionReviewTransition('draft', 'submitted')).not.toThrow()
    for (const next of ['changes_requested', 'reviewed', 'rejected'] as const)
      expect(() => assertDecisionReviewTransition('submitted', next)).not.toThrow()
    expect(() => assertDecisionReviewTransition('changes_requested', 'submitted')).toThrow()
    expect(() => assertDecisionReviewTransition('reviewed', 'submitted')).toThrow()
    expect(() => assertDecisionReviewTransition('withdrawn', 'superseded')).toThrow()
  })
  it('대체는 새 요청 생성에서만 허용하고 종료 요청을 임의로 다시 열지 않습니다', () => {
    expect(() =>
      assertDecisionReviewTransition('changes_requested', 'superseded', true),
    ).not.toThrow()
    expect(() => assertDecisionReviewTransition('reviewed', 'superseded')).toThrow()
    expect(() => assertDecisionReviewTransition('submitted', 'submitted')).toThrow()
  })
})
