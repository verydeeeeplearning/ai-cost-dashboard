import { describe, expect, it } from 'vitest'
import { createProviderFullOracleFixture } from '../../../support/enterprise-evidence-provider-full-oracle'

describe('미채택 공개 카탈로그의 영속 변경 경계', () => {
  it('권리 사슬 없는 manual catalog 참조는 구조화된 채택 필요이며 업무·감사를 남기지 않는다', async () => {
    const f = await createProviderFullOracleFixture()
    const state = async () =>
      (
        await f.database.client.query(`select
      (select count(*)::int from enterprise_decision_cases) cases,
      (select count(*)::int from enterprise_decision_case_revisions) revisions,
      (select count(*)::int from enterprise_decision_alternative_revisions) alternatives,
      (select count(*)::int from audit_events) audits`)
      ).rows[0]
    try {
      const before = await state()
      expect(f.fields.candidates[0]!.evidence[0]!.revisionId).toBe('gpu-prices-2026-10')
      await expect(f.create()).rejects.toMatchObject({
        code: 'VALIDATION_REQUIRED',
        details: { reasonCode: 'FIXED_EVIDENCE_BINDING_REQUIRED' },
      })
      expect(await state()).toEqual(before)
    } finally {
      await f.database.close()
    }
  })
})
