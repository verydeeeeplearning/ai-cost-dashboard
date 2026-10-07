import { describe, expect, it } from 'vitest'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import {
  compareContractCashSchedules,
  cashTotalInPeriod,
  expenseToSignedCash,
  remainingContractObligations,
  type CashEvent,
} from '@/domain/enterprise/contract-cash-schedule'

const period = { start: '2026-01-01T00:00:00Z', end: '2026-04-01T00:00:00Z', timeZone: 'UTC' }
const scope = {
  organizationId: '00000000-0000-4000-8000-000000000001',
  dataMode: 'customer' as const,
}
const evidence = [
  {
    scope: 'public' as const,
    dataType: 'synthetic_fixture' as const,
    revisionId: 'fixture-v1',
    applicabilityRevisionId: 'case-v1',
  },
]
const event = (id: string, amount: string, at = '2026-01-01T00:00:00Z'): CashEvent => ({
  ...scope,
  id,
  at,
  amount: Money.of(Decimal.parse(amount), 'KRW'),
  kind: 'payment',
  paymentStatus: 'due',
  confidence: 'hypothesis',
  evidence,
  originRevision: {
    entityId: '00000000-0000-4000-8000-000000000002',
    revisionId: '00000000-0000-4000-8000-000000000003',
  },
})

describe('지출 명세와 현금 부호·범위', () => {
  it('실제 월300만·100만·100만은 지출명세500만과 signed현금-500만이다', () => {
    const expenses = ['3000000', '1000000', '1000000'].map((value) =>
      Money.of(Decimal.parse(value), 'KRW'),
    )
    const events = expenses.map((expense, index) => ({
      ...event(
        `actual-${index}`,
        expenseToSignedCash(expense).amount.toString(),
        `2026-0${index + 1}-01T00:00:00Z`,
      ),
      paymentStatus: 'paid' as const,
      confidence: 'confirmed' as const,
    }))
    expect(cashTotalInPeriod(scope, period, 'KRW', events).amount.toString()).toBe('-5000000')
    expect(
      remainingContractObligations(scope, 'KRW', events, period.start).confirmed.amount.toString(),
    ).toBe('0')
    expect(() => expenseToSignedCash(Money.of(Decimal.parse('-1'), 'KRW'))).toThrow()
  })
  it('가정의 잔여의무를 확정 의무로 승격하지 않고 다른범위 사건은 거부한다', () => {
    const due = event('due', '-1000000')
    const obligations = remainingContractObligations(scope, 'KRW', [due], period.start)
    expect(obligations.confirmed.amount.toString()).toBe('0')
    expect(obligations.hypothetical.amount.toString()).toBe('1000000')
    expect(() => cashTotalInPeriod(scope, period, 'KRW', [{ ...due, dataMode: 'demo' }])).toThrow()
    expect(() =>
      cashTotalInPeriod(scope, period, 'KRW', [
        { ...due, organizationId: '00000000-0000-4000-8000-000000000004' },
      ]),
    ).toThrow()
    expect(() =>
      cashTotalInPeriod(scope, period, 'KRW', [{ ...due, amount: Money.of(Decimal.ONE, 'USD') }]),
    ).toThrow()
  })
  it('지급일이 지난 미지급 의무를 잔여 의무에서 지우지 않는다', () => {
    const pending = { ...event('overdue', '-1000000'), confidence: 'confirmed' as const }
    const obligations = remainingContractObligations(
      scope,
      'KRW',
      [pending],
      '2026-02-01T00:00:00Z',
    )
    expect(obligations.confirmed.amount.toString()).toBe('1000000')
  })
})

describe('계약 현금 일정과 전환 잔여 의무', () => {
  it('기존 잔여 300만·새 계약 210만·전환 100만을 610만과 증분310만으로 보존한다', () => {
    const existing = [
      event('old-1', '-1000000'),
      event('old-2', '-1000000', '2026-02-01T00:00:00Z'),
      event('old-3', '-1000000', '2026-03-01T00:00:00Z'),
    ]
    const result = compareContractCashSchedules(scope, period, 'KRW', existing, [
      ...existing,
      event('new-1', '-700000'),
      event('new-2', '-700000', '2026-02-01T00:00:00Z'),
      event('new-3', '-700000', '2026-03-01T00:00:00Z'),
      event('transition', '-1000000'),
    ])
    expect(result.keepOutflow.amount.toString()).toBe('3000000')
    expect(result.switchOutflow.amount.toString()).toBe('6100000')
    expect(result.incrementalOutflow.amount.toString()).toBe('3100000')
  })
  it('종료 시각의 사건은 기간 밖이며 같은 지급 사건의 중복은 거부한다', () => {
    const payment = event('one', '-1000000')
    expect(
      cashTotalInPeriod(scope, period, 'KRW', [
        payment,
        event('end', '-9', period.end),
      ]).amount.toString(),
    ).toBe('-1000000')
    expect(() => cashTotalInPeriod(scope, period, 'KRW', [payment, payment])).toThrow()
  })
})
