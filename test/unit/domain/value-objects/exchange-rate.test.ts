import { describe, expect, it } from 'vitest'
import {
  CurrencyMismatchError,
  InvalidArgumentError,
  InvalidCurrencyError,
  InvalidInputError,
} from '@/domain/errors/domain-error'
import { ExchangeRate } from '@/domain/value-objects/exchange-rate'
import { Money } from '@/domain/value-objects/money'
import { captureError } from '../../../support/capture-error'
import { d, usd } from '../../../support/values'

const krw = (text: string) => Money.of(d(text), 'KRW')

// 1달러당 1,355.05원(유럽중앙은행 기준 환율, 2026-09-25)
const rate = ExchangeRate.of('USD', 'KRW', d('1355.05'))

describe('ExchangeRate', () => {
  it('환산 기준 통화의 금액에 환율을 곱해 대상 통화의 금액으로 환산한다', () => {
    // Act
    const converted = rate.convert(usd('22400'))

    // Assert
    expect(converted).toEqual(krw('30353120'))
  })

  it('환산 결과를 반올림하지 않으므로, 요청 1건당 비용처럼 작은 금액도 정밀도를 유지한다', () => {
    expect(rate.convert(usd('0.0012'))).toEqual(krw('1.62606'))
  })

  it('차이 금액처럼 음수인 금액도 같은 환율로 환산한다', () => {
    expect(rate.convert(usd('-100'))).toEqual(krw('-135505'))
  })

  it('환율 값, 통화 쌍, 단위 표기를 보존한다', () => {
    expect(rate.from).toBe('USD')
    expect(rate.to).toBe('KRW')
    expect(rate.value).toEqual(d('1355.05'))
    expect(rate.unit).toBe('KRW/USD')
  })

  it.each(['0', '-1355.05'])('환율은 0보다 커야 한다: %s', (value) => {
    // Act
    const error = captureError(() => ExchangeRate.of('USD', 'KRW', d(value)))

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe('exchangeRate')
  })

  it('형식이 맞지 않는 통화 코드를 거부한다', () => {
    expect(() => ExchangeRate.of('usd', 'KRW', d('1'))).toThrow(InvalidCurrencyError)
    expect(() => ExchangeRate.of('USD', 'KR', d('1'))).toThrow(InvalidCurrencyError)
  })

  it('환산 기준 통화와 대상 통화가 같으면 거부한다', () => {
    expect(() => ExchangeRate.of('USD', 'USD', d('1'))).toThrow(InvalidArgumentError)
  })

  it('환산 기준 통화가 아닌 금액은 환산하지 않는다', () => {
    expect(() => rate.convert(krw('1000'))).toThrow(CurrencyMismatchError)
  })
})
