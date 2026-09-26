import { USER_INPUT_SOURCE } from '@/application/dtos/common'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { ScopedRelease } from '@/application/reference-data/reference-release'
import {
  currencyConversionOf,
  type CurrencyConversion,
} from '@/domain/services/currency-conversion'
import { Decimal } from '@/domain/value-objects/decimal'
import { ExchangeRate } from '@/domain/value-objects/exchange-rate'
import { required } from './required'

/**
 * 시나리오의 표시 통화 환산이다. 표시 통화가 없거나 기준정보 통화와 같으면 환산하지 않는다. 사용자가 입력한 환율이
 * 있으면 기준정보 환율 대신 적용한다. 입력 검사를 통과한 시나리오에만 사용한다.
 */
export function currencyConversionFor(
  input: ScenarioInput,
  release: ScopedRelease,
): CurrencyConversion | undefined {
  const { displayCurrency, exchangeRate } = input
  if (displayCurrency === undefined || displayCurrency === release.currency) {
    return undefined
  }
  const record = required(
    release.exchangeRates.find(({ currency }) => currency === displayCurrency),
    `exchangeRates.${displayCurrency}`,
  )
  return currencyConversionOf(
    {
      rate: ExchangeRate.of(release.currency, record.currency, record.rate),
      asOf: record.asOf,
      sourceRef: record.sourceRef,
    },
    exchangeRate === undefined
      ? undefined
      : { value: Decimal.parse(exchangeRate), sourceRef: USER_INPUT_SOURCE },
  )
}
