import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { currencyConversionOf } from '@/domain/services/currency-conversion'
import { FORMULA_IDS } from '@/domain/services/formula-ids'
import { ExchangeRate } from '@/domain/value-objects/exchange-rate'
import { captureError } from '../../../support/capture-error'
import { d } from '../../../support/values'

const rate = ExchangeRate.of('USD', 'KRW', d('1355.05'))

/** 기준정보에 기록한 환율이다. */
const record = {
  rate,
  asOf: '2026-09-25',
  sourceRef: 'api.frankfurter.dev/v1/2026-09-25?base=USD&symbols=KRW',
}

describe('currencyConversionOf', () => {
  it('기준정보 환율을 적용하고, 근거에 환율, 원본 위치, 기준일을 기록한다', () => {
    // Act
    const conversion = currencyConversionOf(record)

    // Assert
    expect(conversion.rate).toBe(rate)
    expect(conversion.evidence).toEqual({
      formulaId: FORMULA_IDS.currencyConversion,
      inputs: [
        { name: 'exchangeRate', value: '1355.05', unit: 'KRW/USD', sourceRef: record.sourceRef },
      ],
      assumptions: [{ code: 'EXCHANGE_RATE_AS_OF', value: '2026-09-25' }],
    })
  })

  it('사용자가 입력한 환율이 있으면 그 환율을 적용하고, 기준정보 환율을 함께 기록한다', () => {
    // Act
    const conversion = currencyConversionOf(record, { value: d('1400'), sourceRef: 'user-input' })

    // Assert
    expect(conversion.rate).toEqual(ExchangeRate.of('USD', 'KRW', d('1400')))
    expect(conversion.evidence.inputs).toEqual([
      { name: 'exchangeRate', value: '1400', unit: 'KRW/USD', sourceRef: 'user-input' },
      {
        name: 'referenceExchangeRate',
        value: '1355.05',
        unit: 'KRW/USD',
        sourceRef: record.sourceRef,
      },
    ])
    expect(conversion.evidence.assumptions).toEqual([
      { code: 'EXCHANGE_RATE_AS_OF', value: '2026-09-25' },
    ])
  })

  it('사용자가 입력한 환율도 0보다 커야 한다', () => {
    // Act
    const error = captureError(() =>
      currencyConversionOf(record, { value: d('0'), sourceRef: 'user-input' }),
    )

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe('exchangeRate')
  })
})
