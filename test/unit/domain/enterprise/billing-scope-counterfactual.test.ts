import { describe, expect, it } from 'vitest'
import { explainBillingVariance } from '@/domain/enterprise/billing-scope-comparison'
const basis = {
  organizationId: '11111111-1111-4111-8111-111111111111',
  dataMode: 'demo' as const,
  serviceId: '22222222-2222-4222-8222-222222222222',
  period: { start: '2026-09-01T00:00:00.000Z', end: '2026-10-01T00:00:00.000Z', timeZone: 'UTC' },
  currency: 'USD',
  recognitionBasis: 'period_cost' as const,
  scopeKey: 'api',
  boundaryRevisionId: '33333333-3333-4333-8333-333333333333',
  definitionRevisionId: '44444444-4444-4444-8444-444444444444',
  components: ['charge', 'tax', 'credit', 'refund'] as const,
}
describe('청구 차이의 고정 순서 반사실 분해', () => {
  it('수요 20, 단가 -12, 환율 5.4와 미설명 1.6이 총차이 15를 보존한다', () => {
    const value = explainBillingVariance({ ...basis, amount: '100', complete: true }, '115', {
      reproduced: { ...basis, amount: '100', complete: true },
      steps: [
        { factor: 'demand', result: { ...basis, amount: '120', complete: true } },
        { factor: 'price', result: { ...basis, amount: '108', complete: true } },
        { factor: 'fx', result: { ...basis, amount: '113.4', complete: true } },
      ],
    })
    expect(value).toMatchObject({
      status: 'calculated',
      totalDelta: '15',
      baselineAdjustment: '0',
      knownContribution: '13.4',
      residual: '1.6',
      residualMeaning: 'unattributed',
      causalEffect: null,
    })
    expect(value.contributions.map((v) => v.amount)).toEqual(['20', '-12', '5.4'])
  })
  it('요인 순서를 바꾸면 거부한다', () => {
    expect(() =>
      explainBillingVariance({ ...basis, amount: '100', complete: true }, '115', {
        reproduced: { ...basis, amount: '100', complete: true },
        steps: [
          { factor: 'price', result: { ...basis, amount: '108', complete: true } },
          { factor: 'demand', result: { ...basis, amount: '120', complete: true } },
        ],
      }),
    ).toThrow()
  })
  it('미확인 요인 뒤 결과는 연속된 기여로 만들지 않고 잔차에 남긴다', () => {
    const value = explainBillingVariance({ ...basis, amount: '100', complete: true }, '115', {
      reproduced: { ...basis, amount: '100', complete: true },
      steps: [
        { factor: 'demand', result: null },
        { factor: 'price', result: { ...basis, amount: '108', complete: true } },
      ],
    })
    expect(value).toMatchObject({
      knownContribution: '0',
      residual: '15',
      unknownFactors: ['demand', 'price'],
    })
  })
  it('현금 재계산을 기간 원가 기여로 연결하지 않는다', () => {
    const value = explainBillingVariance({ ...basis, amount: '100', complete: true }, '115', {
      reproduced: { ...basis, amount: '100', complete: true },
      steps: [
        {
          factor: 'demand',
          result: { ...basis, recognitionBasis: 'cash', amount: '120', complete: true },
        },
      ],
    })
    expect(value).toMatchObject({
      knownContribution: '0',
      residual: '15',
      unknownFactors: ['demand'],
    })
  })
})
