import { describe, expect, it } from 'vitest'
import {
  isValidEnterpriseAuditDetails,
  type AuditAction,
} from '@/domain/platform/audit/audit-action'
import { uid } from '../../domain/enterprise/decision-fixtures'

describe('안건 감사 허용 계약', () => {
  it.each(['enterprise.decision_case.created', 'enterprise.decision_case.revised'])(
    '서버 개정 식별과 generation만 기록한다: %s',
    (action) => {
      const details = { revisionId: uid(4), generation: 1, dataMode: 'customer' }
      expect(isValidEnterpriseAuditDetails(action as AuditAction, details)).toBe(true)
      expect(
        isValidEnterpriseAuditDetails(action as AuditAction, { ...details, cost: '4000000' }),
      ).toBe(false)
    },
  )
  it('보류·거부 사건의 선택 대안 없음은 null로 기록한다', () => {
    expect(
      isValidEnterpriseAuditDetails('enterprise.decision_recorded', {
        evaluationRunId: uid(200),
        alternativeId: null,
        recordId: uid(201),
      }),
    ).toBe(true)
    for (const field of ['evaluationRunId', 'recordId'])
      expect(
        isValidEnterpriseAuditDetails('enterprise.decision_recorded', {
          evaluationRunId: uid(200),
          alternativeId: null,
          recordId: uid(201),
          [field]: null,
        }),
      ).toBe(false)
    expect(
      isValidEnterpriseAuditDetails('enterprise.decision_case.created', {
        revisionId: null,
        generation: 1,
        dataMode: 'customer',
      }),
    ).toBe(false)
  })
})
