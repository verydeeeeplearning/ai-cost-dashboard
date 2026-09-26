import {
  CurrencyMismatchError,
  InvalidArgumentError,
  InvalidCurrencyError,
} from '@/domain/errors/domain-error'
import { requirePositive } from '@/domain/shared/input-guards'
import type { Decimal } from './decimal'
import { isCurrencyCode, Money } from './money'

/**
 * 환산 기준 통화 1단위에 해당하는 대상 통화 금액이다. 예를 들어 1 USD = 1,355.05 KRW이면 from은 USD,
 * to는 KRW, value는 1355.05다. 환산 결과는 반올림하지 않으며, 표시 단계에서만 자릿수를 줄인다.
 */
export class ExchangeRate {
  readonly from: string
  readonly to: string
  readonly value: Decimal

  private constructor(from: string, to: string, value: Decimal) {
    this.from = from
    this.to = to
    this.value = value
  }

  /** 두 통화는 ISO 4217 형식이고 서로 달라야 하며, 환율은 0보다 커야 한다. */
  static of(from: string, to: string, value: Decimal): ExchangeRate {
    for (const currency of [from, to]) {
      if (!isCurrencyCode(currency)) {
        throw new InvalidCurrencyError(currency)
      }
    }
    if (from === to) {
      throw new InvalidArgumentError(`환산 기준 통화와 대상 통화가 같다: ${from}`)
    }
    requirePositive(value, 'exchangeRate')
    return new ExchangeRate(from, to, value)
  }

  /** 근거에 기록하는 환율 단위다. 예를 들어 'KRW/USD'는 1달러당 원화 금액이다. */
  get unit(): string {
    return `${this.to}/${this.from}`
  }

  /** 환산 기준 통화의 금액을 대상 통화로 환산한다. 다른 통화의 금액은 거부한다. */
  convert(money: Money): Money {
    if (money.currency !== this.from) {
      throw new CurrencyMismatchError(this.from, money.currency)
    }
    return Money.of(money.amount.times(this.value), this.to)
  }
}
