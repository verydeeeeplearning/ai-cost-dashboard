import { createHash } from 'node:crypto'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import type {
  ChargeAmountInput,
  ChargeUnit,
  ChargeUnitConversion,
  ChargeFxConversion,
} from '@/domain/tca/charge-units'

/** 수치는 NIST 공개 정의다. 채택 ID와 청구 단가는 독립 합성 시험 자료다. */
export const NIST_BINARY_PREFIXES = Object.freeze({
  sourceUrl: 'https://physics.nist.gov/cuu/Units/binary.html',
  sourceTitle: 'Definitions of the SI units: The binary prefixes',
  checkedOn: '2026-10-08',
  GB: { bytes: '1000000000' },
  GiB: { bytes: '1073741824' },
})
export const UNIT = Object.freeze({
  token: { id: 'input_token', dimension: 'model_input_tokens' },
  millionToken: { id: 'million_input_tokens', dimension: 'model_input_tokens' },
  GB: { id: 'GB', dimension: 'storage_bytes' },
  GiB: { id: 'GiB', dimension: 'storage_bytes' },
  hour: { id: 'hour', dimension: 'elapsed_time' },
  calibrationA: { id: 'calibration_A', dimension: 'calibration_count' },
  calibrationB: { id: 'calibration_B', dimension: 'calibration_count' },
}) satisfies Readonly<Record<string, ChargeUnit>>
export const PIN = Object.freeze({
  revisionId: 'c0800000-0000-4000-8000-000000000001',
  payloadHash: createHash('sha256').update(JSON.stringify(NIST_BINARY_PREFIXES)).digest('hex'),
  adopted: true,
})
export function unitConversion(
  fromUnit: ChargeUnit = UNIT.GB,
  toUnit: ChargeUnit = UNIT.GiB,
  numerator = NIST_BINARY_PREFIXES.GB.bytes,
  denominator = NIST_BINARY_PREFIXES.GiB.bytes,
): ChargeUnitConversion {
  const factor = { numerator, denominator }
  const isNistDefinition =
    fromUnit.id === UNIT.GB.id &&
    toUnit.id === UNIT.GiB.id &&
    numerator === NIST_BINARY_PREFIXES.GB.bytes &&
    denominator === NIST_BINARY_PREFIXES.GiB.bytes
  // 다른 계수의 개정은 독립 합성 fixture의 내용으로 고정한다.
  const payloadHash = isNistDefinition
    ? PIN.payloadHash
    : createHash('sha256')
        .update(JSON.stringify({ fromUnit, toUnit, factor, mode: 'synthetic_fixture' }))
        .digest('hex')
  return { fromUnit, toUnit, factor, evidence: { ...PIN, payloadHash } }
}
export function fxConversion(numerator = '1400', denominator = '1'): ChargeFxConversion {
  return {
    fromCurrency: 'USD',
    toCurrency: 'KRW',
    factor: { numerator, denominator },
    evidence: {
      ...PIN,
      revisionId: 'c0800000-0000-4000-8000-000000000002',
      payloadHash: createHash('sha256')
        .update(
          JSON.stringify({
            fromCurrency: 'USD',
            toCurrency: 'KRW',
            numerator,
            denominator,
            mode: 'synthetic_fixture',
          }),
        )
        .digest('hex'),
    },
  }
}
export function chargeFixture(
  quantity = '1500000',
  rate = '2',
  per = '1000000',
  quantityUnit: ChargeUnit = UNIT.token,
  rateUnit: ChargeUnit = quantityUnit,
): ChargeAmountInput {
  return {
    quantity: { value: quantity, unit: quantityUnit },
    rate: { price: Money.of(Decimal.parse(rate), 'USD'), per: { quantity: per, unit: rateUnit } },
    currency: 'USD',
    unitConversion: null,
    fxConversion: null,
  }
}
