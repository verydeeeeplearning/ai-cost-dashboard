import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assessDecisionReadiness,
  type DecisionBaselineReadinessInput,
} from '@/domain/enterprise/decision-readiness'
import {
  READINESS_BASELINE_ID as baseline,
  READINESS_CANDIDATE_ID as candidate,
  readinessDraft,
} from '../../../support/enterprise-decision-readiness'

function expectRejected(input: unknown, field: string): void {
  try {
    assessDecisionReadiness(input as DecisionBaselineReadinessInput)
    expect.fail('잘못된 입력을 허용했다.')
  } catch (error) {
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe(field)
  }
}

describe('안건 기준안 준비도와 다음 입력', () => {
  it('누락 기준안은 명시적 미확정·사유·다음 입력과 고정 차단을 반환한다', () => {
    expect(assessDecisionReadiness(readinessDraft())).toEqual({
      scope: 'baseline_selection',
      draftDisposition: 'preserve',
      status: 'undetermined',
      reasonCode: 'BASELINE_MISSING',
      baselineAlternativeRevisionId: null,
      nextInput: {
        field: 'baselineAlternativeRevisionId',
        action: 'select_baseline_alternative',
        candidateAlternativeRevisionIds: [baseline, candidate],
      },
      fixedEvaluation: { status: 'blocked', reasonCode: 'BASELINE_MISSING' },
    })
  })

  it('대안이 없는 초안은 새 기준안 입력을 안내하고 빈 후보를 보존한다', () => {
    const input = { baselineAlternativeRevisionId: null, alternativeRevisionIds: [] }
    expect(assessDecisionReadiness(input)).toMatchObject({
      status: 'undetermined',
      draftDisposition: 'preserve',
      nextInput: { action: 'add_baseline_alternative', candidateAlternativeRevisionIds: [] },
      fixedEvaluation: { status: 'blocked' },
    })
    expect(input).toEqual({ baselineAlternativeRevisionId: null, alternativeRevisionIds: [] })
  })

  it('첫 후보·유일 후보·목록 순서를 기준안 선택으로 추정하지 않는다', () => {
    for (const ids of [[baseline], [candidate, baseline], [candidate]]) {
      const result = assessDecisionReadiness({
        baselineAlternativeRevisionId: null,
        alternativeRevisionIds: ids,
      })
      expect(result).toMatchObject({
        status: 'undetermined',
        baselineAlternativeRevisionId: null,
        fixedEvaluation: { status: 'blocked' },
        nextInput: { candidateAlternativeRevisionIds: ids },
      })
    }
  })

  it.each([baseline, candidate])('명시적으로 지정한 기준안 %s만 유지한다', (selected) => {
    expect(assessDecisionReadiness(readinessDraft(selected))).toEqual({
      scope: 'baseline_selection',
      draftDisposition: 'preserve',
      status: 'ready',
      reasonCode: null,
      baselineAlternativeRevisionId: selected,
      nextInput: null,
      fixedEvaluation: { status: 'baseline_ready', reasonCode: null },
    })
  })

  it('UUID 대소문자로 같은 개정은 인정하지만 원문 선택을 다시 쓰지 않는다', () => {
    const selected = baseline.toUpperCase()
    expect(assessDecisionReadiness(readinessDraft(selected))).toMatchObject({
      status: 'ready',
      baselineAlternativeRevisionId: selected,
    })
  })

  it('대안 한 개의 baseline_ready를 전체 평가 가능으로 확대하지 않는다', () => {
    const result = assessDecisionReadiness({
      baselineAlternativeRevisionId: baseline,
      alternativeRevisionIds: [baseline],
    })
    expect(result.scope).toBe('baseline_selection')
    expect(result.fixedEvaluation.status).toBe('baseline_ready')
    expect(result).not.toHaveProperty('canFreeze')
    expect(result).not.toHaveProperty('fullEvaluationReady')
    expect(result).not.toHaveProperty('selectedAlternativeRevisionId')
  })

  it('기준안 준비 여부와 관계없이 기존 초안 정보를 변경하지 않는다', () => {
    for (const input of [readinessDraft(), readinessDraft(baseline)]) {
      const before = JSON.stringify(input)
      const frozen = Object.freeze({
        ...input,
        alternativeRevisionIds: Object.freeze([...input.alternativeRevisionIds]),
      })
      const first = assessDecisionReadiness(frozen)
      expect(assessDecisionReadiness(frozen)).toEqual(first)
      expect(JSON.stringify(input)).toBe(before)
    }
  })

  it('입력 후보 배열을 바꿔도 반환한 다음 입력의 후보는 그대로다', () => {
    const input = { ...readinessDraft(), alternativeRevisionIds: [baseline, candidate] }
    const result = assessDecisionReadiness(input)
    input.alternativeRevisionIds.reverse()
    input.alternativeRevisionIds.pop()
    expect(result.nextInput?.candidateAlternativeRevisionIds).toEqual([baseline, candidate])
  })

  it('목록에 없는 유효 UUID는 누락으로 숨기거나 첫 후보로 바꾸지 않는다', () => {
    expectRejected(
      readinessDraft('00000000-0000-4000-8000-0000000000c3'),
      'baselineAlternativeRevisionId',
    )
  })

  it.each(['', 'missing', 'not-a-uuid', undefined])('기준안 형식 %s를 거부한다', (value) => {
    expectRejected(
      { ...readinessDraft(), baselineAlternativeRevisionId: value },
      'baselineAlternativeRevisionId',
    )
  })

  it.each(['', 'candidate-key', 0, null])('후보 UUID 형식 %s를 거부한다', (value) => {
    expectRejected(
      { ...readinessDraft(), alternativeRevisionIds: [value] },
      'alternativeRevisionIds',
    )
  })

  it.each([null, undefined, '[]', {}])('명시되지 않은 후보 배열 %s를 거부한다', (value) => {
    expectRejected({ ...readinessDraft(), alternativeRevisionIds: value }, 'alternativeRevisionIds')
  })

  it('대소문자로 중복된 후보도 별도 선택지로 만들지 않는다', () => {
    expectRejected(
      { ...readinessDraft(), alternativeRevisionIds: [baseline, baseline.toUpperCase()] },
      'alternativeRevisionIds',
    )
  })

  it.each([null, undefined, [], 'draft'])('명시 입력 객체가 아닌 %s를 거부한다', (value) => {
    expectRejected(value, 'input')
  })
})
