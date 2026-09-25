import { describe, expect, it } from 'vitest'
import { CurrencyMismatchError, InvalidCurrencyError } from '@/domain/errors/domain-error'
import { Money, isCurrencyCode } from '@/domain/value-objects/money'
import { captureError } from '../../../support/capture-error'
import { d, usd } from '../../../support/values'

const krw = (text: string) => Money.of(d(text), 'KRW')

describe('Money', () => {
  it('같은 통화의 금액을 더한다', () => {
    // Act
    const total = usd('1.5').plus(usd('2.25'))

    // Assert
    expect(total.amount.toString()).toBe('3.75')
    expect(total.currency).toBe('USD')
  })

  it('다른 통화의 금액을 더하면 CurrencyMismatchError가 발생한다', () => {
    expect(() => usd('1').plus(krw('1'))).toThrow(CurrencyMismatchError)
  })

  it('다른 통화의 금액을 빼거나 비교해도 CurrencyMismatchError가 발생한다', () => {
    expect(() => usd('1').minus(krw('1'))).toThrow(CurrencyMismatchError)
    expect(() => usd('1').compare(krw('1'))).toThrow(CurrencyMismatchError)
  })

  it('통화 불일치 오류는 CURRENCY_MISMATCH 코드를 가진다', () => {
    // Act
    const error = captureError(() => usd('1').plus(krw('1')))

    // Assert
    expect(error).toBeInstanceOf(CurrencyMismatchError)
    expect((error as CurrencyMismatchError).code).toBe('CURRENCY_MISMATCH')
  })

  it.each(['usd', 'US', 'USDX', '', '12A', 'U$D'])(
    '형식이 맞지 않는 통화 코드를 거부한다: %j',
    (currency) => {
      expect(() => Money.of(d('1'), currency)).toThrow(InvalidCurrencyError)
    },
  )

  it('ISO 4217 형식의 세 글자 대문자 통화 코드를 허용한다', () => {
    expect(krw('1000').currency).toBe('KRW')
  })

  it('isCurrencyCode는 세 글자 대문자 통화 코드만 참으로 판단한다', () => {
    expect(isCurrencyCode('USD')).toBe(true)
    expect(isCurrencyCode('usd')).toBe(false)
    expect(isCurrencyCode('USDX')).toBe(false)
  })

  it('차이 계산을 위해 음수 금액을 허용한다', () => {
    // Act
    const difference = usd('100').minus(usd('250'))

    // Assert
    expect(difference.amount.toString()).toBe('-150')
    expect(difference.isNegative()).toBe(true)
  })

  it('Decimal 배수로 곱하고 나눈다', () => {
    expect(usd('10').times(d('2.5')).amount.toString()).toBe('25')
    expect(usd('10').dividedBy(d('4')).amount.toString()).toBe('2.5')
  })

  it('zero는 지정한 통화의 0 금액이다', () => {
    // Act
    const zero = Money.zero('USD')

    // Assert
    expect(zero.isZero()).toBe(true)
    expect(zero.currency).toBe('USD')
  })

  it('equals는 통화와 금액이 모두 같을 때만 참이다', () => {
    expect(usd('1.5').equals(usd('1.50'))).toBe(true)
    expect(usd('1.5').equals(usd('2'))).toBe(false)
    expect(usd('1').equals(krw('1'))).toBe(false)
  })

  it('compare는 같은 통화의 금액 크기를 비교한다', () => {
    expect(usd('1').compare(usd('2'))).toBe(-1)
    expect(usd('2').compare(usd('2.0'))).toBe(0)
    expect(usd('3').compare(usd('2'))).toBe(1)
  })

  it('toString은 금액과 통화 코드를 표시한다', () => {
    expect(usd('12.5').toString()).toBe('12.5 USD')
  })
})
