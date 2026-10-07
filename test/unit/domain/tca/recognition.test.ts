import { describe, expect, it } from 'vitest'
import { recognizeCostLine } from '@/domain/tca/recognition'
import { calculatedCost, unknownCost } from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { fixture, id, money } from './ledger-fixture'

describe('달력 기간과 현금 시점별 비용 인식', () => {
  it('시간대 formatter가 교체돼도 같은 기간의 금액과 자정 거부가 유지된다', () => {
    const { boundary, ledger } = fixture()
    const line = { ...ledger.lines[8]!, recognitionPolicy: 'equal_months' as const }
    const before = recognizeCostLine(line, boundary)
    for (const zone of Intl.supportedValuesOf('timeZone').slice(0, 135)) {
      const localLine = { ...line, servicePeriod: { ...line.servicePeriod, timeZone: zone } }
      const localBoundary = { ...boundary, period: { ...boundary.period, timeZone: zone } }
      try {
        recognizeCostLine(localLine, localBoundary)
      } catch (error) {
        expect(error).toMatchObject({ code: 'INVALID_INPUT', field: 'period' })
      }
    }
    expect(recognizeCostLine(line, boundary)).toEqual(before)
    expect(() =>
      recognizeCostLine(
        { ...line, servicePeriod: { ...line.servicePeriod, start: '2026-10-01T00:01:00Z' } },
        boundary,
      ),
    ).toThrow()
  })
  it('환산 전 기간 소수를 먼저 반올림해 환율만큼 오차를 키우지 않는다', () => {
    const { boundary, ledger } = fixture()
    const line = {
      ...ledger.lines[0]!,
      originalAmount: calculatedCost(Money.of(Decimal.ONE, 'USD')),
      servicePeriod: { ...boundary.period, end: '2027-01-01T00:00:00Z' },
      recognitionPolicy: 'equal_months' as const,
      fx: { revisionId: id(888), fromCurrency: 'USD', toCurrency: 'KRW', rate: '1400' },
    }
    expect(recognizeCostLine(line, { ...boundary, fxPolicyRevisionId: id(888) })).toEqual(
      calculatedCost(money('466.666666666667')),
    )
  })
  it('윤년 2월의 29일 중 19일을 달력 일수로 인식한다', () => {
    const { boundary, ledger } = fixture()
    const line = {
      ...ledger.lines[0]!,
      originalAmount: calculatedCost(money('290')),
      servicePeriod: {
        start: '2024-02-01T00:00:00Z',
        end: '2024-03-01T00:00:00Z',
        timeZone: 'UTC',
      },
      recognitionPolicy: 'calendar_days' as const,
    }
    expect(
      recognizeCostLine(line, {
        ...boundary,
        period: { ...line.servicePeriod, start: '2024-02-11T00:00:00Z' },
      }),
    ).toEqual(calculatedCost(money('190')))
  })
  it('일광절약 전환의 23시간도 선언한 현지 달력 하루로 계산한다', () => {
    const { boundary, ledger } = fixture()
    const line = {
      ...ledger.lines[0]!,
      originalAmount: calculatedCost(money('3100')),
      servicePeriod: {
        start: '2024-03-01T00:00:00-05:00',
        end: '2024-04-01T00:00:00-04:00',
        timeZone: 'America/New_York',
      },
      recognitionPolicy: 'calendar_days' as const,
    }
    expect(
      recognizeCostLine(line, {
        ...boundary,
        period: {
          start: '2024-03-10T00:00:00-05:00',
          end: '2024-03-11T00:00:00-04:00',
          timeZone: 'America/New_York',
        },
      }),
    ).toEqual(calculatedCost(money('100')))
  })
  it('3개월에 나눈 1원의 반올림 잔액을 누적 인식으로 보존한다', () => {
    const { boundary, ledger } = fixture()
    const line = {
      ...ledger.lines[0]!,
      originalAmount: calculatedCost(money('1')),
      servicePeriod: {
        start: '2026-01-01T00:00:00Z',
        end: '2026-04-01T00:00:00Z',
        timeZone: 'UTC',
      },
      recognitionPolicy: 'equal_months' as const,
    }
    const values = [1, 2, 3].map((month) =>
      recognizeCostLine(line, {
        ...boundary,
        period: {
          start: `2026-0${month}-01T00:00:00Z`,
          end: `2026-0${month + 1}-01T00:00:00Z`,
          timeZone: 'UTC',
        },
      }),
    )
    expect(values).toEqual(
      ['0.333333333333', '0.333333333334', '0.333333333333'].map((value) =>
        calculatedCost(money(value)),
      ),
    )
    expect(
      values.reduce(
        (total, value) => (value.status === 'calculated' ? total.plus(value.value) : total),
        money('0'),
      ),
    ).toEqual(money('1'))
  })
  it('보고 금액의 부분 기간을 정책 없이 임의 배분하지 않는다', () => {
    const { boundary, ledger } = fixture()
    expect(
      recognizeCostLine(ledger.lines[0]!, {
        ...boundary,
        period: { ...boundary.period, start: '2026-10-15T00:00:00Z' },
      }),
    ).toMatchObject({ status: 'unknown', reasonCode: 'PARTIAL_PERIOD_POLICY_MISSING' })
  })
  it('현금 날짜 미확인·기간 밖·실제 0을 서로 구분한다', () => {
    const { boundary, ledger } = fixture(),
      cash = { ...boundary, recognitionBasis: 'nominal_cash' as const }
    expect(recognizeCostLine({ ...ledger.lines[0]!, cashDate: null }, cash)).toMatchObject({
      status: 'unknown',
    })
    expect(
      recognizeCostLine({ ...ledger.lines[0]!, cashDate: cash.period.end }, cash),
    ).toMatchObject({ status: 'not_applicable' })
    expect(
      recognizeCostLine({ ...ledger.lines[0]!, originalAmount: calculatedCost(money('0')) }, cash),
    ).toEqual(calculatedCost(money('0')))
  })
  it('미산정 원금의 알려진 부분합도 같은 기간·고정 환율로만 인식한다', () => {
    const { boundary, ledger } = fixture()
    const line = {
      ...ledger.lines[0]!,
      originalAmount: unknownCost(
        'ADDITIONAL_SUPPORT_MISSING',
        ['support'],
        Money.of(Decimal.parse('12'), 'USD'),
      ),
      servicePeriod: { ...boundary.period, end: '2027-10-01T00:00:00Z' },
      recognitionPolicy: 'equal_months' as const,
      fx: { revisionId: id(888), fromCurrency: 'USD', toCurrency: 'KRW', rate: '1400' },
    }
    expect(recognizeCostLine(line, { ...boundary, fxPolicyRevisionId: id(888) })).toEqual(
      unknownCost('ADDITIONAL_SUPPORT_MISSING', ['support'], money('1400')),
    )
    expect(() => recognizeCostLine(line, { ...boundary, fxPolicyRevisionId: id(889) })).toThrow()
  })
  it('회수 가능 세금과 회수 미확인을 포함 세금과 구분한다', () => {
    const { boundary, ledger } = fixture(),
      policy = { ...boundary, taxPolicy: 'include_nonrecoverable' as const }
    const tax = { ...ledger.lines[0]!, chargeType: 'tax' as const }
    expect(recognizeCostLine({ ...tax, taxRecoverable: true }, policy)).toMatchObject({
      status: 'not_applicable',
    })
    expect(recognizeCostLine({ ...tax, taxRecoverable: null }, policy)).toMatchObject({
      status: 'unknown',
    })
    expect(recognizeCostLine({ ...tax, taxRecoverable: false }, policy)).toMatchObject({
      status: 'calculated',
    })
  })
})
