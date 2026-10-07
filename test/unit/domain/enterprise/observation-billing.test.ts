import { describe, it, expect } from 'vitest'
import { billingCostObservation } from '@/domain/enterprise/billing-observation-adapter'
const row = {
  recordKind: 'cost',
  periodStart: '2026-10-01',
  periodEnd: '2026-11-01',
  costKind: 'invoiced_cost',
  component: 'credit',
  amount: '-100',
  currency: 'KRW',
  quantity: '',
  unit: '',
}
const mapping = {
  organizationId: '00000000-0000-4000-8000-000000000001',
  dataMode: 'demo' as const,
  serviceId: '00000000-0000-4000-8000-000000000002',
  recognitionBasis: 'period_cost' as const,
  scopeKey: 'api',
  economicEventId: 'invoice:1',
  complete: true,
}
describe('원 청구 의미를 보존하는 관측 adapter', () => {
  it('음수 credit·비용종류·원열·UTC 월을 보존한다', () => {
    expect(billingCostObservation(row, mapping)).toMatchObject({
      original: row,
      observation: {
        amount: '-100',
        representation: 'invoiced_cost',
        period: {
          start: '2026-10-01T00:00:00.000Z',
          end: '2026-11-01T00:00:00.000Z',
          timeZone: 'UTC',
        },
      },
    })
  })
  it('매출 유형·양수 credit·비용과 사용량 혼합은 거부한다', () => {
    for (const change of [{ recordKind: 'revenue' }, { amount: '100' }, { recordKind: 'usage' }])
      expect(() => billingCostObservation({ ...row, ...change }, mapping)).toThrow()
  })
})
