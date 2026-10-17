import { expect, it } from 'vitest'
import { syntheticCompanyMacroCashFlow } from '@/infrastructure/enterprise/synthetic-company-macro-policy'
const scope = { organizationId: '00000000-0000-4000-8000-000000000001', dataMode: 'demo' as const }
const pin = {
  ...scope,
  caseId: '00000000-0000-4000-8000-000000000002',
  caseRevisionId: '00000000-0000-4000-8000-000000000003',
  evaluationRunId: '00000000-0000-4000-8000-000000000004',
  evaluationFingerprint: 'a'.repeat(64),
  alternativeRevisionId: '00000000-0000-4000-8000-000000000005',
  serviceId: '00000000-0000-4000-8000-000000000006',
  serviceRevisionId: '00000000-0000-4000-8000-000000000007',
  period: { start: '2026-01-01T00:00:00Z', end: '2026-02-01T00:00:00Z', timeZone: 'UTC' },
  currency: 'KRW',
  evidence: {
    ...scope,
    scope: 'organization' as const,
    dataType: 'synthetic_fixture' as const,
    revisionId: '00000000-0000-4000-8000-000000000008',
    applicabilityRevisionId: '00000000-0000-4000-8000-000000000009',
  },
}
it('회사 고정 시스템 계획을 기존 현금흐름 형식으로 공급하고 실제 지급을 주장하지 않습니다', () => {
  const input = syntheticCompanyMacroCashFlow(pin)
  expect(input?.flows.map((flow) => flow.amount.amount.toString())).toEqual(['-1000000', '1100000'])
  expect(
    input?.flows.every((flow) => flow.confidence === 'hypothesis' && flow.paymentStatus === 'due'),
  ).toBe(true)
  expect(input?.flows[1]?.at).toBe('2026-01-31T00:00:00.000Z')
  expect(input?.baselineRevision.revisionId).toBe(pin.caseRevisionId)
  expect(
    syntheticCompanyMacroCashFlow({ ...pin, period: { ...pin.period, timeZone: 'Asia/Seoul' } })
      ?.reviewPeriod.timeZone,
  ).toBe('Asia/Seoul')
})
it('설정에 없는 통화·부분 월·customer에는 현금 계획을 추측해 공급하지 않습니다', () => {
  expect(syntheticCompanyMacroCashFlow({ ...pin, currency: 'EUR' })).toBeNull()
  expect(
    syntheticCompanyMacroCashFlow({
      ...pin,
      period: { ...pin.period, end: '2026-01-20T00:00:00Z' },
    }),
  ).toBeNull()
  expect(syntheticCompanyMacroCashFlow({ ...pin, dataMode: 'customer' })).toBeNull()
})
