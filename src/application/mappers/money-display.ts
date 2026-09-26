import type { CostValueDto, MoneyDto } from '@/application/dtos/common'
import type { CostValue } from '@/domain/value-objects/cost-value'
import type { ExchangeRate } from '@/domain/value-objects/exchange-rate'
import type { Money } from '@/domain/value-objects/money'
import { toCostValueDto, toMoneyDto } from './domain-dto'

/**
 * 결과 금액을 표시 통화의 DTO로 바꾸는 매퍼다. 금액은 기준정보 통화로 계산을 마치고, 결과 DTO를 만들 때 이 매퍼로
 * 한 번만 환산한다. 환산한 금액에는 환산 전 금액(original)을 함께 기록한다. 계산 근거의 입력값과 입력 화면이 다시
 * 보여주는 기준정보 단가는 이 매퍼를 사용하지 않고 기준정보 통화로 유지한다.
 */
export interface MoneyDisplay {
  readonly money: (value: Money) => MoneyDto
  /** 미산정과 적용 불가 상태와 사유는 유지하고, 미산정의 산정 부분 금액도 환산한다. */
  readonly cost: (value: CostValue) => CostValueDto
}

/** 환산하지 않는 매퍼다. 표시 통화가 기준정보 통화와 같을 때 사용한다. */
export const SOURCE_CURRENCY_DISPLAY: MoneyDisplay = Object.freeze({
  money: (value: Money) => toMoneyDto(value),
  cost: (value: CostValue) => toCostValueDto(value),
})

/** 환율로 표시 통화의 매퍼를 만든다. 환율이 없으면 환산하지 않는 매퍼다. */
export function moneyDisplayOf(rate: ExchangeRate | undefined): MoneyDisplay {
  if (rate === undefined) {
    return SOURCE_CURRENCY_DISPLAY
  }
  const money = (value: Money): MoneyDto =>
    Object.freeze({ ...toMoneyDto(rate.convert(value)), original: toMoneyDto(value) })
  return Object.freeze({ money, cost: (value: CostValue) => toCostValueDto(value, money) })
}
