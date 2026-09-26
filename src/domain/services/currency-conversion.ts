import type { Decimal } from '@/domain/value-objects/decimal'
import { createEvidence, evidenceInput, type Evidence } from '@/domain/value-objects/evidence'
import { ExchangeRate } from '@/domain/value-objects/exchange-rate'
import { ASSUMPTION_CODES, FORMULA_IDS } from './formula-ids'

/** 기준정보에 기록한 환율과 그 기준일, 원본 위치다. */
export interface ExchangeRateRecord {
  readonly rate: ExchangeRate
  /** 환율 기준일(YYYY-MM-DD)이다. */
  readonly asOf: string
  readonly sourceRef: string
}

/** 사용자가 입력한 환율이다. 통화 쌍은 기준정보 환율과 같다. */
export interface ExchangeRateOverride {
  readonly value: Decimal
  /** 사용자 입력 표시다. */
  readonly sourceRef: string
}

/** 표시 통화 환산에 적용하는 환율과 그 근거다. */
export interface CurrencyConversion {
  readonly rate: ExchangeRate
  readonly evidence: Evidence
}

/**
 * 표시 통화 환산에 적용할 환율과 근거를 정한다. 사용자가 입력한 환율이 있으면 기준정보 환율 대신 적용하고,
 * 근거에는 두 환율을 함께 기록한다. 환율 기준일은 기준정보 환율의 기준일이다.
 */
export function currencyConversionOf(
  record: ExchangeRateRecord,
  override?: ExchangeRateOverride,
): CurrencyConversion {
  const reference = record.rate
  const rate =
    override === undefined
      ? reference
      : ExchangeRate.of(reference.from, reference.to, override.value)
  const inputs =
    override === undefined
      ? [evidenceInput('exchangeRate', reference.value, reference.unit, record.sourceRef)]
      : [
          evidenceInput('exchangeRate', rate.value, rate.unit, override.sourceRef),
          evidenceInput('referenceExchangeRate', reference.value, reference.unit, record.sourceRef),
        ]
  return Object.freeze({
    rate,
    evidence: createEvidence(FORMULA_IDS.currencyConversion, inputs, [
      { code: ASSUMPTION_CODES.exchangeRateAsOf, value: record.asOf },
    ]),
  })
}
