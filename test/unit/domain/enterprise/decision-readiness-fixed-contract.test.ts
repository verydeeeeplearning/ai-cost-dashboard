import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { assertDecisionCaseRevision } from '@/domain/enterprise/decision-case'
import { assessDecisionReadiness } from '@/domain/enterprise/decision-readiness'
import { evaluateDecisionCase } from '@/domain/enterprise/decision-evaluation'
import { caseRevision, makeAlternative, uid } from './decision-fixtures'

describe('실제 순수 안건 평가와 신규 기준안 준비도 계약', () => {
  it('기존 nullable draft 규칙으로 초안을 보존하고 준비도는 고정을 차단한다', () => {
    const draft = {
      ...caseRevision,
      state: 'draft' as const,
      baselineAlternativeRevisionId: null,
    }
    const before = JSON.stringify(draft)
    expect(() => assertDecisionCaseRevision(draft)).not.toThrow()
    expect(assessDecisionReadiness(draft)).toMatchObject({
      status: 'undetermined',
      reasonCode: 'BASELINE_MISSING',
      draftDisposition: 'preserve',
      fixedEvaluation: { status: 'blocked' },
    })
    expect(() => evaluateDecisionCase(draft, [makeAlternative(6), makeAlternative(8)])).toThrow(
      InvalidInputError,
    )
    expect(JSON.stringify(draft)).toBe(before)
  })

  it('준비도 소비 분기로 누락 초안을 고정 evaluator에 보내지 않는다', () => {
    const draft = { ...caseRevision, state: 'draft' as const, baselineAlternativeRevisionId: null }
    const readiness = assessDecisionReadiness(draft)
    const fixed =
      readiness.fixedEvaluation.status === 'baseline_ready'
        ? evaluateDecisionCase(draft, [makeAlternative(6), makeAlternative(8)])
        : null
    expect(readiness.nextInput?.field).toBe('baselineAlternativeRevisionId')
    expect(fixed).toBeNull()
  })

  it('사용자가 기준안을 명시한 뒤 기존 evaluator가 그 고정 개정만 사용한다', () => {
    const explicit = { ...caseRevision, baselineAlternativeRevisionId: uid(8) }
    const readiness = assessDecisionReadiness(explicit)
    expect(readiness.fixedEvaluation.status).toBe('baseline_ready')
    const fixed = evaluateDecisionCase(explicit, [makeAlternative(6), makeAlternative(8)])
    expect(fixed.inputManifest.baselineAlternativeRevisionId).toBe(uid(8))
    expect(readiness.baselineAlternativeRevisionId).toBe(uid(8))
  })

  it('새 초안의 누락·후보 순서 변경이 이전 고정 manifest와 결과를 바꾸지 않는다', () => {
    const fixed = evaluateDecisionCase(caseRevision, [makeAlternative(6), makeAlternative(8)])
    const bytes = JSON.stringify(fixed)
    for (const ids of [
      [uid(6), uid(8)],
      [uid(8), uid(6)],
    ]) {
      const draft = {
        ...caseRevision,
        state: 'draft' as const,
        baselineAlternativeRevisionId: null,
        alternativeRevisionIds: ids,
      }
      expect(assessDecisionReadiness(draft).status).toBe('undetermined')
      expect(JSON.stringify(fixed)).toBe(bytes)
    }
  })
})
