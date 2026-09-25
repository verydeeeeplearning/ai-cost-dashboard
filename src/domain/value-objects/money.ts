import { CurrencyMismatchError, InvalidCurrencyError } from '@/domain/errors/domain-error'
import type { Comparison } from './comparison'
import { Decimal } from './decimal'

const CURRENCY_CODE_PATTERN = /^[A-Z]{3}$/

/** ISO 4217 형식(대문자 3자리)의 통화 코드인지 판단한다. */
export function isCurrencyCode(value: string): boolean {
  return CURRENCY_CODE_PATTERN.test(value)
}

/** 통화 코드를 가진 불변 금액이다. 통화가 다른 금액은 환산 없이 계산하지 않는다. */
export class Money {
  readonly amount: Decimal
  readonly currency: string

  private constructor(amount: Decimal, currency: string) {
    this.amount = amount
    this.currency = currency
  }

  /** 통화 코드는 ISO 4217 형식(대문자 3자리)이어야 한다. 차이 계산을 위해 음수 금액을 허용한다. */
  static of(amount: Decimal, currency: string): Money {
    if (!isCurrencyCode(currency)) {
      throw new InvalidCurrencyError(currency)
    }
    return new Money(amount, currency)
  }

  static zero(currency: string): Money {
    return Money.of(Decimal.ZERO, currency)
  }

  plus(other: Money): Money {
    this.assertSameCurrency(other)
    return new Money(this.amount.plus(other.amount), this.currency)
  }

  minus(other: Money): Money {
    this.assertSameCurrency(other)
    return new Money(this.amount.minus(other.amount), this.currency)
  }

  times(factor: Decimal): Money {
    return new Money(this.amount.times(factor), this.currency)
  }

  dividedBy(divisor: Decimal): Money {
    return new Money(this.amount.dividedBy(divisor), this.currency)
  }

  compare(other: Money): Comparison {
    this.assertSameCurrency(other)
    return this.amount.compare(other.amount)
  }

  equals(other: Money): boolean {
    return this.currency === other.currency && this.amount.equals(other.amount)
  }

  isZero(): boolean {
    return this.amount.isZero()
  }

  isNegative(): boolean {
    return this.amount.isNegative()
  }

  toString(): string {
    return `${this.amount.toString()} ${this.currency}`
  }

  private assertSameCurrency(other: Money): void {
    if (this.currency !== other.currency) {
      throw new CurrencyMismatchError(this.currency, other.currency)
    }
  }
}
