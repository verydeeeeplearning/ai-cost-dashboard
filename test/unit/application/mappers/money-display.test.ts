import { describe, expect, it } from 'vitest'
import { moneyDisplayOf, SOURCE_CURRENCY_DISPLAY } from '@/application/mappers/money-display'
import { CurrencyMismatchError } from '@/domain/errors/domain-error'
import { calculatedCost, notApplicableCost, unknownCost } from '@/domain/value-objects/cost-value'
import { ExchangeRate } from '@/domain/value-objects/exchange-rate'
import { Money } from '@/domain/value-objects/money'
import { d, usd } from '../../../support/values'

// 1달러당 1,355.05원으로 원화 표시한다.
const krw = moneyDisplayOf(ExchangeRate.of('USD', 'KRW', d('1355.05')))

const converted = (amount: string, original: string) => ({
  amount,
  currency: 'KRW',
  original: { amount: original, currency: 'USD' },
})

describe('moneyDisplayOf', () => {
  it('환율이 없으면 금액을 기준정보 통화 그대로 반환한다', () => {
    expect(moneyDisplayOf(undefined)).toBe(SOURCE_CURRENCY_DISPLAY)
    expect(SOURCE_CURRENCY_DISPLAY.money(usd('22400'))).toEqual({
      amount: '22400',
      currency: 'USD',
    })
    expect(SOURCE_CURRENCY_DISPLAY.cost(calculatedCost(usd('1')))).toEqual({
      status: 'calculated',
      value: { amount: '1', currency: 'USD' },
    })
  })

  it('금액을 표시 통화로 환산하고, 환산 전 금액을 함께 반환한다', () => {
    expect(krw.money(usd('22400'))).toEqual(converted('30353120', '22400'))
  })

  it('산정 값은 금액을 환산한다', () => {
    expect(krw.cost(calculatedCost(usd('22400')))).toEqual({
      status: 'calculated',
      value: converted('30353120', '22400'),
    })
  })

  it('미산정 값은 사유와 누락 필드를 유지하고, 산정 부분 금액을 환산한다', () => {
    expect(krw.cost(unknownCost('MISSING_PRICE', ['pricePerGpu'], usd('100')))).toEqual({
      status: 'unknown',
      reasonCode: 'MISSING_PRICE',
      missingFields: ['pricePerGpu'],
      knownPartial: converted('135505', '100'),
    })
  })

  it('산정 부분 금액이 없는 미산정 값과 적용 불가 값은 금액 없이 사유만 반환한다', () => {
    expect(krw.cost(unknownCost('MISSING_PRICE', ['pricePerGpu']))).toEqual({
      status: 'unknown',
      reasonCode: 'MISSING_PRICE',
      missingFields: ['pricePerGpu'],
    })
    expect(krw.cost(notApplicableCost('NO_USAGE'))).toEqual({
      status: 'not_applicable',
      reasonCode: 'NO_USAGE',
    })
  })

  it('환산 기준 통화가 아닌 금액은 거부한다', () => {
    expect(() => krw.money(Money.of(d('1'), 'EUR'))).toThrow(CurrencyMismatchError)
  })
})
