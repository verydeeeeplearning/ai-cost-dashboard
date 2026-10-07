import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { assertDecisionRecord, type DecisionRecord } from '@/domain/enterprise/decision-case'
import { decisionScope, uid } from './decision-fixtures'

const evaluation = {
  ...decisionScope,
  evaluationRunId: uid(200),
  caseRevisionId: uid(4),
  alternativeRevisionIds: [uid(6), uid(8)],
}
const record: DecisionRecord = {
  ...decisionScope,
  id: uid(201),
  caseRevisionId: uid(4),
  evaluationRunId: uid(200),
  selectionType: 'select',
  selectedAlternativeRevisionId: uid(8),
  reason: '합성 가정을 확인하고 조건부로 선택',
  conditions: ['실제 표본 확인'],
  recordedAt: '2026-10-07T00:00:00Z',
  recordedBy: uid(101),
  supersedesRecordId: null,
}

describe('평가와 별도의 선택 사건', () => {
  it('고정 평가의 대안 선택과 이유가 있는 보류를 각각 허용한다', () => {
    expect(() => assertDecisionRecord(record, evaluation)).not.toThrow()
    expect(() =>
      assertDecisionRecord(
        { ...record, selectionType: 'defer', selectedAlternativeRevisionId: null },
        evaluation,
      ),
    ).not.toThrow()
  })
  it('평가 밖의 대안과 다른 조직·안건의 평가를 선택하지 못한다', () => {
    expect(() =>
      assertDecisionRecord({ ...record, selectedAlternativeRevisionId: uid(99) }, evaluation),
    ).toThrow(InvalidInputError)
    expect(() => assertDecisionRecord({ ...record, organizationId: uid(99) }, evaluation)).toThrow(
      InvalidInputError,
    )
    expect(() => assertDecisionRecord({ ...record, caseRevisionId: uid(99) }, evaluation)).toThrow(
      InvalidInputError,
    )
    expect(() => assertDecisionRecord({ ...record, selectionType: 'defer' }, evaluation)).toThrow(
      InvalidInputError,
    )
  })
})
