import { describe, expect, it } from 'vitest'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import {
  evaluateInvestmentCashFlow,
  type InvestmentCashFlow,
} from '@/domain/enterprise/investment-cash-flow'

const scope = {
  organizationId: '00000000-0000-4000-8000-000000000001',
  dataMode: 'customer' as const,
}
const metadata = {
  ...scope,
  kind: 'operating_net' as const,
  paymentStatus: 'due' as const,
  confidence: 'hypothesis' as const,
  originRevision: {
    entityId: '00000000-0000-4000-8000-000000000002',
    revisionId: '00000000-0000-4000-8000-000000000003',
  },
  evidence: [
    {
      scope: 'public' as const,
      dataType: 'synthetic_fixture' as const,
      revisionId: 'fixture-v1',
      applicabilityRevisionId: 'case-v1',
    },
  ],
}
const flows: InvestmentCashFlow[] = [
  {
    id: 'initial',
    at: '2026-01-01T00:00:00Z',
    periodIndex: 0,
    amount: Money.of(Decimal.parse('-10000000'), 'KRW'),
  },
  {
    id: 'year-1',
    at: '2027-01-01T00:00:00Z',
    periodIndex: 1,
    amount: Money.of(Decimal.parse('6000000'), 'KRW'),
  },
  {
    id: 'year-2',
    at: '2028-01-01T00:00:00Z',
    periodIndex: 2,
    amount: Money.of(Decimal.parse('6000000'), 'KRW'),
  },
].map((flow) => ({ ...metadata, ...flow }))
const input = {
  ...scope,
  reviewPeriod: { start: '2026-01-01T00:00:00Z', end: '2029-01-01T00:00:00Z', timeZone: 'UTC' },
  baselineRevision: metadata.originRevision,
  currency: 'KRW',
  cashBasis: 'nominal' as const,
  rateBasis: 'nominal' as const,
  operatingCostsIncluded: true,
  flows,
}
describe('고정 증분 현금의 할인 평가', () => {
  it('독립 유리수 50000000/121원을 한번 반올림하고 실제 2년말에 회수한다', () => {
    const result = evaluateInvestmentCashFlow({
      ...input,
      policy: { kind: 'periodic_discrete', version: 1, rate: '0.1', allowNegativeRate: false },
    })
    expect(result.npv.status).toBe('calculated')
    if (result.npv.status === 'calculated')
      expect(result.npv.value.amount.toString()).toBe('413223.140495867769')
    expect(result.paybackAt).toBe('2028-01-01T00:00:00.000Z')
    expect(result.cashTotal.amount.toString()).toBe('2000000')
  })
  it('할인율이 미입수이면 NPV만 보류하고 현금과 명목회수를 유지한다', () => {
    const result = evaluateInvestmentCashFlow({
      ...input,
      policy: { kind: 'periodic_discrete', version: 1, rate: null, allowNegativeRate: false },
    })
    expect(result.npv.status).toBe('unknown')
    expect(result.paybackAt).toBe('2028-01-01T00:00:00.000Z')
    expect(result.cashTotal.amount.toString()).toBe('2000000')
  })
  it.each([
    ['-1', false, 'INVALID_DISCOUNT_BASE'],
    ['-1.1', true, 'INVALID_DISCOUNT_BASE'],
    ['-0.1', false, 'NEGATIVE_RATE_NOT_ADOPTED'],
    ['1.01', false, 'DISCOUNT_SUPPORT_LIMIT'],
    ['-0.91', true, 'DISCOUNT_SUPPORT_LIMIT'],
  ] as const)(
    '할인율%s의 제한%s에서도 명목회수는 유지한다',
    (rate, allowNegativeRate, reasonCode) => {
      const result = evaluateInvestmentCashFlow({
        ...input,
        policy: { kind: 'periodic_discrete', version: 1, rate, allowNegativeRate },
      })
      expect(result.npv).toMatchObject({ status: 'unknown', reasonCode })
      expect(result.cashTotal.amount.toString()).toBe('2000000')
      expect(result.paybackAt).toBe('2028-01-01T00:00:00.000Z')
    },
  )
  it.each([
    ['0', '2000000'],
    ['-0.5', '26000000'],
  ] as const)('명시채택 할인율%s를 적용한 독립 결과는%s다', (rate, expected) => {
    const result = evaluateInvestmentCashFlow({
      ...input,
      policy: { kind: 'periodic_discrete', version: 1, rate, allowNegativeRate: true },
    })
    if (result.npv.status !== 'calculated') throw new Error('산정 결과가 필요하다.')
    expect(result.npv.value.amount.toString()).toBe(expected)
  })
  it('상쇄 항목을 개별 반올림하지 않고 합산순서와 JSON왕복에 같은 결과를 반환한다', () => {
    const policy = {
      kind: 'periodic_discrete' as const,
      version: 1 as const,
      rate: '0.1',
      allowNegativeRate: false,
    }
    const source = evaluateInvestmentCashFlow({ ...input, policy })
    const reordered = evaluateInvestmentCashFlow({ ...input, flows: flows.toReversed(), policy })
    expect(JSON.parse(JSON.stringify(reordered))).toEqual(JSON.parse(JSON.stringify(source)))
    const tiny = Array.from({ length: 3 }, (_, index) => ({
      ...flows[1]!,
      id: `tiny-${index}`,
      amount: Money.of(Decimal.parse('0.000000000001'), 'KRW'),
    }))
    const result = evaluateInvestmentCashFlow({
      ...input,
      flows: tiny,
      policy: { ...policy, rate: '1' },
    })
    if (result.npv.status !== 'calculated') throw new Error('산정 결과가 필요하다.')
    expect(result.npv.value.amount.toString()).toBe('0.000000000002')
  })
  it.each([
    ['2026-01-01', '2026-07-02T00:00:00Z', '9535870.83250334211'],
    ['2024-01-01', '2025-01-01T00:00:00Z', '9088535.548268738237'],
  ] as const)(
    'Actual365Fixed의%s→%s를 Python Decimal100자리 독립oracle%s로 검증한다',
    (originDate, at, expected) => {
      // 독립 oracle: Decimal(10000000) * exp(-days/365 * ln(Decimal('1.1'))), prec=100, HALF_EVEN.
      const result = evaluateInvestmentCashFlow({
        ...input,
        reviewPeriod: {
          start: `${originDate}T00:00:00Z`,
          end: '2029-01-01T00:00:00Z',
          timeZone: 'UTC',
        },
        flows: [{ ...flows[1]!, at, amount: Money.of(Decimal.parse('10000000'), 'KRW') }],
        policy: {
          kind: 'dated_effective_annual',
          version: 1,
          rate: '0.1',
          allowNegativeRate: false,
          originDate,
          dayCount: 'actual_365_fixed',
          timeZone: 'UTC',
        },
      })
      if (result.npv.status !== 'calculated') throw new Error('산정 결과가 필요하다.')
      expect(result.npv.value.amount.toString()).toBe(expected)
    },
  )
  it('정확한5제곱 관계의73일분수는11백만/1.1=10백만이다', () => {
    const result = evaluateInvestmentCashFlow({
      ...input,
      flows: [
        {
          ...flows[1]!,
          at: '2026-03-15T00:00:00Z',
          amount: Money.of(Decimal.parse('11000000'), 'KRW'),
        },
      ],
      policy: {
        kind: 'dated_effective_annual',
        version: 1,
        rate: '0.61051',
        allowNegativeRate: false,
        originDate: '2026-01-01',
        dayCount: 'actual_365_fixed',
        timeZone: 'UTC',
      },
    })
    if (result.npv.status !== 'calculated') throw new Error('산정 결과가 필요하다.')
    expect(result.npv.value.amount.toString()).toBe('10000000')
  })
  it('기술정밀도가 최종12자리를 확정하지못해도 현금합계는 유지한다', () => {
    const at = new Date(
      Date.parse('2026-01-01T00:00:00Z') + (99 * 365 + 1) * 86400000,
    ).toISOString()
    const result = evaluateInvestmentCashFlow({
      ...input,
      reviewPeriod: { ...input.reviewPeriod, end: '2127-01-01T00:00:00Z' },
      flows: [{ ...flows[1]!, at, amount: Money.of(Decimal.ONE, 'KRW') }],
      policy: {
        kind: 'dated_effective_annual',
        version: 1,
        rate: '-0.9',
        allowNegativeRate: true,
        originDate: '2026-01-01',
        dayCount: 'actual_365_fixed',
        timeZone: 'UTC',
      },
    })
    expect(result.npv).toMatchObject({ status: 'unknown', reasonCode: 'DISCOUNT_PRECISION_FAILED' })
    expect(result.cashTotal.amount.toString()).toBe('1')
  })
  it('순현금범위미확인·분수periodic시점은 NPV만 보류한다', () => {
    const policy = {
      kind: 'periodic_discrete' as const,
      version: 1 as const,
      rate: '0.1',
      allowNegativeRate: false,
    }
    expect(
      evaluateInvestmentCashFlow({ ...input, operatingCostsIncluded: false, policy }).npv,
    ).toMatchObject({ status: 'unknown', reasonCode: 'OPERATING_CASH_SCOPE_UNCONFIRMED' })
    const result = evaluateInvestmentCashFlow({
      ...input,
      flows: flows.map((flow) => ({ ...flow, periodIndex: 0.5 })),
      policy,
    })
    expect(result.npv).toMatchObject({ status: 'unknown', reasonCode: 'UNSUPPORTED_DISCOUNT_TIME' })
    expect(result.cashTotal.amount.toString()).toBe('2000000')
  })
  it('다른통화·다른조직·명목실질혼합·중복사건은 거부한다', () => {
    const policy = {
      kind: 'periodic_discrete' as const,
      version: 1 as const,
      rate: '0.1',
      allowNegativeRate: false,
    }
    expect(() => evaluateInvestmentCashFlow({ ...input, rateBasis: 'real', policy })).toThrow()
    expect(() =>
      evaluateInvestmentCashFlow({ ...input, flows: [...flows, flows[0]!], policy }),
    ).toThrow()
    expect(() =>
      evaluateInvestmentCashFlow({
        ...input,
        flows: [{ ...flows[0]!, amount: Money.of(Decimal.ONE, 'USD') }],
        policy,
      }),
    ).toThrow()
    expect(() =>
      evaluateInvestmentCashFlow({
        ...input,
        flows: [{ ...flows[0]!, organizationId: '00000000-0000-4000-8000-000000000004' }],
        policy,
      }),
    ).toThrow()
  })
  it('같은날유입유출은 먼저 합치고 검토기간밖잔존현금은 합계에서 제외한다', () => {
    const policy = {
      kind: 'periodic_discrete' as const,
      version: 1 as const,
      rate: '0',
      allowNegativeRate: false,
    }
    const result = evaluateInvestmentCashFlow({
      ...input,
      flows: [
        ...flows,
        {
          ...flows[2]!,
          id: 'same-day-expense',
          amount: Money.of(Decimal.parse('-3000000'), 'KRW'),
        },
        {
          ...flows[2]!,
          id: 'future-salvage',
          at: input.reviewPeriod.end,
          amount: Money.of(Decimal.parse('2400000'), 'KRW'),
        },
      ],
      policy,
    })
    expect(result.paybackAt).toBeNull()
    expect(result.cashTotal.amount.toString()).toBe('-1000000')
    expect(result.excludedFlows.map((flow) => flow.id)).toEqual(['future-salvage'])
  })
  it('기술지원10000사건을 처리하고10001개는 입력한도로 거부한다', () => {
    const policy = {
      kind: 'periodic_discrete' as const,
      version: 1 as const,
      rate: '0',
      allowNegativeRate: false,
    }
    const many = Array.from({ length: 10000 }, (_, index) => ({
      ...flows[1]!,
      id: `event-${index}`,
      amount: Money.of(Decimal.ONE, 'KRW'),
    }))
    const result = evaluateInvestmentCashFlow({ ...input, flows: many, policy })
    if (result.npv.status !== 'calculated') throw new Error('산정 결과가 필요하다.')
    expect(result.npv.value.amount.toString()).toBe('10000')
    expect(() =>
      evaluateInvestmentCashFlow({
        ...input,
        flows: [...many, { ...many[0]!, id: 'extra' }],
        policy,
      }),
    ).toThrow()
  })
  it('현금이 비어도 미입수 할인율을 0으로 가정하지 않는다', () => {
    const result = evaluateInvestmentCashFlow({
      ...input,
      flows: [],
      policy: { kind: 'periodic_discrete', version: 1, rate: null, allowNegativeRate: false },
    })
    expect(result.npv).toMatchObject({ status: 'unknown', reasonCode: 'MISSING_DISCOUNT_RATE' })
    expect(result.cashTotal.amount.toString()).toBe('0')
  })
  it('지원한도 안의9999개 큰현금의 파생합계를 입력문자열길이로 잘라내지 않는다', () => {
    const many = Array.from({ length: 9999 }, (_, index) => ({
      ...flows[1]!,
      id: `large-${index}`,
      amount: Money.of(Decimal.parse('999999999999999999999999.999999999999'), 'KRW'),
    }))
    const result = evaluateInvestmentCashFlow({
      ...input,
      flows: many,
      policy: { kind: 'periodic_discrete', version: 1, rate: '0', allowNegativeRate: false },
    })
    if (result.npv.status !== 'calculated') throw new Error('지원 범위의 합계가 필요하다.')
    expect(result.npv.value.amount.toString()).toBe('9998999999999999999999999999.999999990001')
  })
  it('동일 할인시점의 반대 현금은 정확히 상쇄해 분수지수오차를 중복 확대하지 않는다', () => {
    const at = new Date(
      Date.parse('2026-01-01T00:00:00Z') + (99 * 365 + 1) * 86400000,
    ).toISOString()
    const result = evaluateInvestmentCashFlow({
      ...input,
      reviewPeriod: { ...input.reviewPeriod, end: '2127-01-01T00:00:00Z' },
      flows: [
        { ...flows[1]!, id: 'in', at, amount: Money.of(Decimal.ONE, 'KRW') },
        { ...flows[1]!, id: 'out', at, amount: Money.of(Decimal.parse('-1'), 'KRW') },
      ],
      policy: {
        kind: 'dated_effective_annual',
        version: 1,
        rate: '-0.9',
        allowNegativeRate: true,
        originDate: '2026-01-01',
        dayCount: 'actual_365_fixed',
        timeZone: 'UTC',
      },
    })
    if (result.npv.status !== 'calculated')
      throw new Error('동일 시점의 합계0은 정확히 산정해야 한다.')
    expect(result.npv.value.amount.toString()).toBe('0')
  })
  it('할인기간·금액·고유일수의 기술상한을 초과해도 원래현금은 유지한다', () => {
    const periodic = {
      kind: 'periodic_discrete' as const,
      version: 1 as const,
      rate: '0',
      allowNegativeRate: false,
    }
    const longPeriod = evaluateInvestmentCashFlow({
      ...input,
      flows: [{ ...flows[1]!, periodIndex: 1201 }],
      policy: periodic,
    })
    expect(longPeriod.npv).toMatchObject({
      status: 'unknown',
      reasonCode: 'DISCOUNT_SUPPORT_LIMIT',
    })
    expect(longPeriod.cashTotal.amount.toString()).toBe('6000000')
    const largeAmount = evaluateInvestmentCashFlow({
      ...input,
      flows: [
        { ...flows[1]!, amount: Money.of(Decimal.parse('1000000000000000000000001'), 'KRW') },
      ],
      policy: periodic,
    })
    expect(largeAmount.npv).toMatchObject({
      status: 'unknown',
      reasonCode: 'DISCOUNT_SUPPORT_LIMIT',
    })
    expect(largeAmount.cashTotal.amount.toString()).toBe('1000000000000000000000001')
    const dates = Array.from({ length: 1201 }, (_, day) => ({
      ...flows[1]!,
      id: `date-${day}`,
      at: new Date(Date.parse('2026-01-01T00:00:00Z') + day * 86400000).toISOString(),
      amount: Money.of(Decimal.ONE, 'KRW'),
    }))
    const tooManyDates = evaluateInvestmentCashFlow({
      ...input,
      reviewPeriod: { ...input.reviewPeriod, end: '2030-01-01T00:00:00Z' },
      flows: dates,
      policy: {
        kind: 'dated_effective_annual',
        version: 1,
        rate: '0',
        allowNegativeRate: false,
        originDate: '2026-01-01',
        dayCount: 'actual_365_fixed',
        timeZone: 'UTC',
      },
    })
    expect(tooManyDates.npv).toMatchObject({
      status: 'unknown',
      reasonCode: 'DISCOUNT_SUPPORT_LIMIT',
    })
    expect(tooManyDates.cashTotal.amount.toString()).toBe('1201')
  })
  it('실질기준끼리 평가한 현금은 실질기준으로 명시해 명목현금으로 표시하지 않는다', () => {
    const result = evaluateInvestmentCashFlow({
      ...input,
      cashBasis: 'real',
      rateBasis: 'real',
      policy: { kind: 'periodic_discrete', version: 1, rate: '0', allowNegativeRate: false },
    })
    expect(result.cashBasis).toBe('real')
    expect(result.cashTotal.amount.toString()).toBe('2000000')
  })
})
