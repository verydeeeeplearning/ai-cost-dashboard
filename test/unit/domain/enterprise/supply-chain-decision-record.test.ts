import { describe, expect, it } from 'vitest'
import { assertDecisionRecord } from '@/domain/enterprise/decision-case'
import { decisionRecordSchema } from '@/infrastructure/persistence/decision-case-schema'
import { decisionScope, uid } from './decision-fixtures'

const legacy = {
  ...decisionScope,
  id: uid(201),
  caseRevisionId: uid(4),
  evaluationRunId: uid(200),
  selectionType: 'defer' as const,
  selectedAlternativeRevisionId: null,
  reason: '검증 조건을 확인합니다.',
  conditions: [],
  recordedAt: '2026-10-07T00:00:00Z',
  recordedBy: uid(101),
  supersedesRecordId: null,
}
const ref = {
  ...decisionScope,
  evaluationRunId: legacy.evaluationRunId,
  caseRevisionId: legacy.caseRevisionId,
  alternativeRevisionIds: [uid(6), uid(8)],
}

describe('새 고정 평가의 선택 사건 형식 구분', () => {
  it('명시한 새 형식은 엄격히 왕복하고 구형 payload에 필드를 주입하지 않습니다', () => {
    const value = { ...legacy, evaluationContractVersion: 'token-supply-chain/1' as const }
    expect(decisionRecordSchema.safeParse(value).success).toBe(true)
    expect(decisionRecordSchema.parse(legacy)).toEqual(legacy)
    expect(
      decisionRecordSchema.safeParse({ ...value, evaluationContractVersion: 'latest' }).success,
    ).toBe(false)
  })
  it('동일 ID여도 새 사건을 구형 평가로 해석하지 않습니다', () => {
    const value = { ...legacy, evaluationContractVersion: 'token-supply-chain/1' as const }
    expect(() => assertDecisionRecord(value, ref)).toThrow()
    const supplyRef = { ...ref, evaluationContractVersion: 'token-supply-chain/1' as const }
    expect(() => assertDecisionRecord(value, supplyRef)).not.toThrow()
    expect(() => assertDecisionRecord(legacy, supplyRef)).toThrow()
  })
  it('새 평가 안에 있는 대안도 실행 적격성이 확인되지 않으면 선택하지 못합니다', () => {
    const value = {
      ...legacy,
      evaluationContractVersion: 'token-supply-chain/1' as const,
      selectionType: 'select' as const,
      selectedAlternativeRevisionId: uid(8),
    }
    const pending = {
      ...ref,
      evaluationContractVersion: 'token-supply-chain/1' as const,
      executionEligibleAlternativeRevisionIds: [],
    }
    expect(() => assertDecisionRecord(value, pending)).toThrow()
    const eligible = { ...pending, executionEligibleAlternativeRevisionIds: [uid(8)] }
    expect(() => assertDecisionRecord(value, eligible)).not.toThrow()
    expect(() =>
      assertDecisionRecord(
        { ...value, selectionType: 'defer', selectedAlternativeRevisionId: null },
        pending,
      ),
    ).not.toThrow()
  })
})
