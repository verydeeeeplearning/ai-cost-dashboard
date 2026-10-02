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

/** 선택한 환율 개정의 근거 위치다. 개정 ID로 값·기준일·원문 근거를 다시 찾을 수 있다. */
export const fxRevisionSourceRef = (revisionId: string) => `fx-revision:${revisionId}`

/**
 * 시나리오의 표시 통화 환산이다. 표시 통화가 없거나 기준정보 통화와 같으면 환산하지 않는다. 형식 5에서 환율 개정을
 * 선택했으면 입력에 고정한 개정의 값과 기준일을 적용하고(2C 6-2), 사용자가 입력한 환율이 있으면 기준정보 환율 대신
 * 적용한다. 계산 중에 외부나 최신 환율을 조회하지 않는다. 입력 검사를 통과한 시나리오에만 사용한다.
 */
export function currencyConversionFor(
  input: Pick<ScenarioInput, 'displayCurrency' | 'exchangeRate' | 'references'>,
  release: ScopedRelease,
): CurrencyConversion | undefined {
  const { displayCurrency, exchangeRate } = input
  if (displayCurrency === undefined || displayCurrency === release.currency) {
    return undefined
  }
  const selection = input.references?.exchangeRate
  const revisionId = input.references?.exchangeRateRevisionId ?? null
  if (selection !== undefined && revisionId !== null)
    return currencyConversionOf({
      rate: ExchangeRate.of(release.currency, displayCurrency, Decimal.parse(selection.rate)),
      asOf: selection.asOf,
      sourceRef: fxRevisionSourceRef(revisionId),
    })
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
