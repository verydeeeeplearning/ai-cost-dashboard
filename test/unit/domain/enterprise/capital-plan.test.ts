import { describe, expect, it } from 'vitest'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { capitalPeriodCost, type CapitalPlan } from '@/domain/enterprise/capital-plan'
import { capitalCashSchedule } from '@/domain/enterprise/capital-cash-schedule'
import { expenseToSignedCash, type CashEvent } from '@/domain/enterprise/contract-cash-schedule'

const scope = {
  organizationId: '00000000-0000-4000-8000-000000000001',
  dataMode: 'customer' as const,
}
const revision = {
  entityId: '00000000-0000-4000-8000-000000000002',
  revisionId: '00000000-0000-4000-8000-000000000003',
}
const evidence = [
  {
    scope: 'public' as const,
    dataType: 'synthetic_fixture' as const,
    revisionId: 'fixture-v1',
    applicabilityRevisionId: 'case-v1',
  },
]
const money = (value: string) => Money.of(Decimal.parse(value), 'KRW')
const metadata = {
  ...scope,
  revision,
  confidence: 'hypothesis' as const,
  evidence,
  startsAt: '2026-01-01T00:00:00Z',
}
const purchase: CapitalPlan = {
  ...metadata,
  kind: 'purchase',
  purchasePrice: money('12000000'),
  lifeMonths: 36,
  residualValue: money('2400000'),
  monthlyOperatingCost: money('400000'),
}
const period = { start: metadata.startsAt, end: '2027-01-01T00:00:00Z', timeZone: 'UTC' }
const payments = (amount: string): CashEvent[] =>
  Array.from({ length: 12 }, (_, index) => ({
    ...scope,
    id: `month-${index}`,
    at: `2026-${String(index + 1).padStart(2, '0')}-01T00:00:00Z`,
    amount: expenseToSignedCash(money(amount)),
    kind: 'payment',
    paymentStatus: 'due',
    confidence: 'hypothesis',
    evidence,
    originRevision: revision,
  }))
describe('구매·임대의 관리 원가와 현금 일정', () => {
  it('구매의12개월원가800만과현금1680만·임대960만을 독립 계산한다', () => {
    const cost = capitalPeriodCost(purchase, 12)
    expect(cost.status).toBe('calculated')
    if (cost.status === 'calculated') expect(cost.value.amount.toString()).toBe('8000000')
    const cash = capitalCashSchedule(purchase, period, payments('400000'))
    expect(cash.outflow.amount.toString()).toBe('16800000')
    expect(cash.events.some((event) => event.kind === 'sale')).toBe(false)
    const lease: CapitalPlan = {
      ...metadata,
      kind: 'lease',
      monthlyRent: money('800000'),
      monthlyOperatingCost: money('0'),
    }
    const leaseCost = capitalPeriodCost(lease, 12)
    if (leaseCost.status === 'calculated') expect(leaseCost.value.amount.toString()).toBe('9600000')
    expect(capitalCashSchedule(lease, period, payments('800000')).outflow.amount.toString()).toBe(
      '9600000',
    )
  })
  it('36개월 매각견적은 일정에 남기지만12개월현금에 넣지 않는다', () => {
    const sale: CashEvent = {
      ...payments('0')[0]!,
      id: 'sale-at-36',
      at: '2029-01-01T00:00:00Z',
      kind: 'sale',
      amount: money('2400000'),
    }
    const result = capitalCashSchedule(purchase, period, payments('400000'), {
      event: sale,
      quotationEvidence: evidence,
    })
    expect(result.events.find((event) => event.id === sale.id)?.at).toBe(sale.at)
    expect(result.outflow.amount.toString()).toBe('16800000')
    expect(() =>
      capitalCashSchedule(purchase, period, payments('400000'), {
        event: { ...sale, at: '2026-12-01T00:00:00Z' },
        quotationEvidence: [],
      }),
    ).toThrow()
  })
  it('잔존미입수는 기간원가만보류하고 구매현금은 그대로 계산한다', () => {
    if (purchase.kind !== 'purchase') throw new Error('구매 fixture가 필요하다.')
    const noResidual = { ...purchase, residualValue: null }
    const cost = capitalPeriodCost(noResidual, 12)
    expect(cost).toMatchObject({ status: 'unknown', reasonCode: 'RESIDUAL_VALUE_UNCONFIRMED' })
    if (cost.status === 'unknown') expect(cost.knownPartial?.amount.toString()).toBe('4800000')
    expect(
      capitalCashSchedule(noResidual, period, payments('400000')).outflow.amount.toString(),
    ).toBe('16800000')
  })
  it('구매액보다 큰잔존·다른통화·사용기간초과·중복지급은 거부한다', () => {
    if (purchase.kind !== 'purchase') throw new Error('구매 fixture가 필요하다.')
    expect(() => capitalPeriodCost({ ...purchase, residualValue: money('12000001') }, 12)).toThrow()
    expect(() =>
      capitalPeriodCost({ ...purchase, monthlyOperatingCost: Money.of(Decimal.ONE, 'USD') }, 12),
    ).toThrow()
    expect(() => capitalPeriodCost(purchase, 37)).toThrow()
    const events = payments('400000')
    expect(() => capitalCashSchedule(purchase, period, [...events, events[0]!])).toThrow()
  })
})
