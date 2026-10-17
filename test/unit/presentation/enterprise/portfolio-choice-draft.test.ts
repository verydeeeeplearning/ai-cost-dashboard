import { describe, expect, it } from 'vitest'
import {
  emptyPortfolioChoiceDraft,
  selectPortfolioEvaluation,
  selectPortfolioAlternative,
  portfolioChoiceFromDraft,
  portfolioChoiceRemovalReason,
  portfolioChoiceDraft,
} from '@/presentation/enterprise/portfolio-choice-draft'
import type { DecisionEvaluationOption } from '@/application/enterprise/dtos/decision-evaluation-options'

const option: DecisionEvaluationOption = {
  evaluationRunId: '00000000-0000-4000-8000-000000000003',
  evaluationFingerprint: 'a'.repeat(64),
  caseRevisionId: '00000000-0000-4000-8000-000000000001',
  caseName: '고정 안건 이름',
  format: 'ai-cost-dashboard/decision-evaluation',
  version: 1,
  engineVersion: 'fixed-v1',
  createdAt: '2026-10-13T00:00:00Z',
  period: { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' },
  currency: 'KRW',
  sourceState: 'readable',
  alternatives: [
    {
      alternativeRevisionId: '00000000-0000-4000-8000-000000000002',
      alternativeName: '고정 대안',
      period: { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' },
    },
  ],
}
describe('투자 후보 임시 편집', () => {
  it('저장 후보의 평가를 바꾸면 이전 고정 이름과 권리 확인 표지를 함께 비웁니다', () => {
    const previous = {
      ...emptyPortfolioChoiceDraft('row', option.period.start),
      originalAuthorized: true,
      frozenCaseName: '이전 개정 안건',
      frozenAlternativeName: '이전 선택 대안',
    }
    const changed = selectPortfolioEvaluation(previous, option)
    expect(changed.alternativeRevisionId).toBeNull()
    expect(changed.originalAuthorized).toBe(false)
    expect(changed.frozenCaseName).toBeUndefined()
    expect(changed.frozenAlternativeName).toBeUndefined()
    expect(changed.reference).toBe(option)
  })
  it('품질 제약이 참조하는 후보는 제약을 수정하기 전에 제거하지 않습니다', () => {
    const row = emptyPortfolioChoiceDraft('first', option.period.start)
    expect(
      portfolioChoiceRemovalReason([row], 'first', [{ kind: 'quality', choiceId: 'first' }]),
    ).toContain('품질')
  })
  it('응답의 잘못된 UUID는 저장 후보로 변환하지 않습니다', () => {
    const row = selectPortfolioAlternative(
      selectPortfolioEvaluation(emptyPortfolioChoiceDraft('row', option.period.start), {
        ...option,
        evaluationRunId: 'invalid-id',
      }),
      option.alternatives[0]!.alternativeRevisionId,
    )
    expect(portfolioChoiceFromDraft(row, '00000000-0000-4000-8000-000000000004')).toBeNull()
  })
  it('현재 권리로 확인한 동일 네 참조 표시만 목록 밖 저장 후보로 복원합니다', () => {
    const fresh = selectPortfolioAlternative(
      selectPortfolioEvaluation(emptyPortfolioChoiceDraft('row', option.period.start), option),
      option.alternatives[0]!.alternativeRevisionId,
    )
    const choice = portfolioChoiceFromDraft(fresh, '00000000-0000-4000-8000-000000000004')!
    const display = {
      choiceId: choice.id,
      caseId: '00000000-0000-4000-8000-000000000005',
      caseRevisionId: choice.caseRevisionId,
      alternativeRevisionId: choice.alternativeRevisionId,
      evaluationRunId: choice.evaluationRunId,
      evaluationFingerprint: choice.evaluationFingerprint,
      frozenCaseName: option.caseName,
      frozenAlternativeName: option.alternatives[0]!.alternativeName,
    }
    const restored = portfolioChoiceDraft(choice, true, display)
    expect(restored.originalAuthorized).toBe(true)
    expect(portfolioChoiceFromDraft(restored)).toEqual(choice)
    const wrong = portfolioChoiceDraft(choice, true, {
      ...display,
      evaluationFingerprint: 'b'.repeat(64),
    })
    expect(portfolioChoiceFromDraft(wrong)).toBeNull()
    expect(wrong.frozenCaseName).toBeUndefined()
  })
  it('빈 후보는 평가 참조를 만들어 내거나 저장 후보로 변환하지 않습니다', () => {
    const draft = emptyPortfolioChoiceDraft('local-row', option.period.start)
    expect(draft.reference).toBeNull()
    expect(portfolioChoiceFromDraft(draft)).toBeNull()
  })
  it('대안이 하나여도 평가 선택만으로 저장 참조가 완성되지 않습니다', () => {
    const draft = selectPortfolioEvaluation(
      emptyPortfolioChoiceDraft('local-row', option.period.start),
      option,
    )
    expect(portfolioChoiceFromDraft(draft)).toBeNull()
    const selected = selectPortfolioAlternative(
      draft,
      option.alternatives[0]!.alternativeRevisionId,
    )
    expect(
      portfolioChoiceFromDraft(selected, '00000000-0000-4000-8000-000000000004'),
    ).toMatchObject({
      caseRevisionId: option.caseRevisionId,
      evaluationRunId: option.evaluationRunId,
      evaluationFingerprint: option.evaluationFingerprint,
      alternativeRevisionId: option.alternatives[0]!.alternativeRevisionId,
    })
  })
  it('평가를 바꾸면 대안을 비우고 기존 자원 참조를 재확인하게 합니다', () => {
    const selected = selectPortfolioAlternative(
      selectPortfolioEvaluation(emptyPortfolioChoiceDraft('row', option.period.start), option),
      option.alternatives[0]!.alternativeRevisionId,
    )
    const changed = selectPortfolioEvaluation(
      { ...selected, resourceUsageRevisionIds: ['old-resource'] },
      { ...option, evaluationRunId: '00000000-0000-4000-8000-000000000005' },
    )
    expect(changed.alternativeRevisionId).toBeNull()
    expect(changed.resourcesConfirmed).toBe(false)
    expect(portfolioChoiceFromDraft(changed)).toBeNull()
  })
  it('다른 후보가 의존하는 후보는 관계를 해제하기 전까지 제거하지 않습니다', () => {
    const first = emptyPortfolioChoiceDraft('first', option.period.start)
    const second = {
      ...emptyPortfolioChoiceDraft('second', option.period.start),
      dependsOnChoiceIds: ['first'],
    }
    expect(portfolioChoiceRemovalReason([first, second], 'first')).toContain('선행')
    expect(portfolioChoiceRemovalReason([first, second], 'second')).toBeNull()
  })
})
