import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { calculateChargeAmount, type ChargeAmountInput } from '@/domain/tca/charge-units'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import {
  chargeFixture,
  fxConversion,
  PIN,
  UNIT,
  unitConversion,
} from '../../../support/tca/charge-units-fixture'

function amount(input: ChargeAmountInput): string {
  const result = calculateChargeAmount(input)
  expect(result.cost.status).toBe('calculated')
  if (result.cost.status !== 'calculated') throw new Error('산정 금액이 필요하다.')
  return result.cost.value.amount.toString()
}
function unknown(input: ChargeAmountInput, reasonCode: string, field: string): void {
  const result = calculateChargeAmount(input)
  expect(result.cost).toMatchObject({ status: 'unknown', reasonCode, missingFields: [field] })
  expect(result.exactAmount).toBeNull()
  expect(result.appliedConversionPins).toEqual([])
  expect('knownPartial' in result.cost).toBe(false)
  expect('value' in result.cost).toBe(false)
}
describe('T08 명시 단위·단가 분모·통화의 독립 oracle', () => {
  it.each([
    ['1500000', '2', '1000000', '3'],
    ['1500000', '2', '1000', '3000'],
    ['1.5', '2', '1', '3'],
    ['0', '2', '1000', '0'],
    ['3', '-2', '2', '-3'],
  ])('사용량 %s과 단가 %s의 분모 %s에서 %s를 산정한다', (q, rate, per, expected) => {
    expect(amount(chargeFixture(q, rate, per))).toBe(expected)
  })
  it('GB와 GiB를 전환 근거 없이 동일 단위로 처리하지 않는다', () => {
    unknown(
      chargeFixture('1', '1', '1', UNIT.GB, UNIT.GiB),
      'CHARGE_UNIT_CONVERSION_REQUIRED',
      'unitConversion',
    )
  })
  it('사용량 0도 단위 불일치의 근거를 대신하지 않는다', () => {
    unknown(
      chargeFixture('0', '1', '1', UNIT.GB, UNIT.GiB),
      'CHARGE_UNIT_CONVERSION_REQUIRED',
      'unitConversion',
    )
  })
  it('NIST의 명시한 GB에서 GiB 계수만 적용한다', () => {
    const result = calculateChargeAmount({
      ...chargeFixture('1', '1', '1', UNIT.GB, UNIT.GiB),
      unitConversion: unitConversion(),
    })
    expect(result.cost.status === 'calculated' && result.cost.value.amount.toString()).toBe(
      '0.931322574615',
    )
    expect(result.exactAmount).toEqual({ numerator: '1953125', denominator: '2097152' })
    expect(result.appliedConversionPins).toEqual([PIN])
  })
  it('GiB에서 GB로 전환하려면 그 방향의 근거를 명시한다', () => {
    expect(
      amount({
        ...chargeFixture('1', '1', '1', UNIT.GiB, UNIT.GB),
        unitConversion: unitConversion(UNIT.GiB, UNIT.GB, '1073741824', '1000000000'),
      }),
    ).toBe('1.073741824')
    unknown(
      {
        ...chargeFixture('1', '1', '1', UNIT.GiB, UNIT.GB),
        unitConversion: unitConversion(),
      },
      'CHARGE_UNIT_CONVERSION_INVALID',
      'unitConversion',
    )
  })
  it('단위의 대소문자와 별칭을 자동으로 같게 취급하지 않는다', () => {
    unknown(
      chargeFixture('1', '1', '1', { ...UNIT.GB, id: 'gb' }, UNIT.GB),
      'CHARGE_UNIT_CONVERSION_REQUIRED',
      'unitConversion',
    )
  })
  it('백만 토큰이라는 다른 단위에도 채택한 전환 계수가 필요하다', () => {
    const input = chargeFixture('1.5', '2', '1', UNIT.millionToken, UNIT.token)
    unknown(input, 'CHARGE_UNIT_CONVERSION_REQUIRED', 'unitConversion')
    expect(
      amount({
        ...input,
        unitConversion: unitConversion(UNIT.millionToken, UNIT.token, '1000000', '1'),
      }),
    ).toBe('3000000')
  })
  it('같은 ID라도 차원이 다르면 산정하지 않는다', () => {
    unknown(
      chargeFixture('1', '1', '1', UNIT.GB, { ...UNIT.GB, dimension: 'network_bits' }),
      'CHARGE_DIMENSION_MISMATCH',
      'rate.per.unit.dimension',
    )
  })
  it('전환 근거가 있어도 서로 다른 차원을 변환하지 않는다', () => {
    unknown(
      {
        ...chargeFixture('1', '1', '1', UNIT.GB, UNIT.hour),
        unitConversion: unitConversion(UNIT.GB, UNIT.hour, '1', '1'),
      },
      'CHARGE_DIMENSION_MISMATCH',
      'rate.per.unit.dimension',
    )
  })
  it.each([
    ['quantity', 'CHARGE_QUANTITY_MISSING'],
    ['rate', 'CHARGE_RATE_MISSING'],
  ] as const)('%s 누락을 실제 0과 구분한다', (field, reason) => {
    unknown({ ...chargeFixture(), [field]: null }, reason, field)
  })
  it('단가의 금액·숫자 분모·단위는 독립 필수 입력이다', () => {
    const f = chargeFixture()
    unknown({ ...f, rate: { ...f.rate!, price: null } }, 'CHARGE_RATE_MISSING', 'rate.price')
    unknown({ ...f, rate: { ...f.rate!, per: null } }, 'CHARGE_DENOMINATOR_INVALID', 'rate.per')
    unknown(
      { ...f, rate: { ...f.rate!, per: { ...f.rate!.per!, unit: null } } },
      'CHARGE_UNIT_INVALID',
      'rate.per.unit',
    )
    unknown(
      { ...f, quantity: { ...f.quantity!, unit: null } },
      'CHARGE_UNIT_INVALID',
      'quantity.unit',
    )
  })
  it.each(['0', '-1', 'NaN', 'Infinity', '1e3', '0.0000000000001'])(
    '분모 %s를 미산정으로 제한한다',
    (per) => {
      unknown(chargeFixture('1', '2', per), 'CHARGE_DENOMINATOR_INVALID', 'rate.per.quantity')
    },
  )
  it.each(['-1', 'NaN', 'Infinity', '1e3', '', '0.0000000000001'])(
    '사용량 %s를 미산정으로 제한한다',
    (q) => {
      unknown(chargeFixture(q), 'CHARGE_QUANTITY_INVALID', 'quantity.value')
    },
  )
  it('빈 단위·공백 별칭·빈 차원을 허용하지 않는다', () => {
    for (const unit of [
      { ...UNIT.GB, id: '' },
      { ...UNIT.GB, id: ' GB' },
      { ...UNIT.GB, dimension: '' },
    ]) {
      unknown(chargeFixture('1', '1', '1', unit), 'CHARGE_UNIT_INVALID', 'quantity.unit')
    }
  })
  it.each([
    { ...PIN, adopted: false },
    { ...PIN, revisionId: 'latest' },
    { ...PIN, payloadHash: 'not-a-hash' },
    { ...PIN, payloadHash: '' },
  ])('채택하지 않거나 고정되지 않은 근거를 거부한다', (evidence) => {
    unknown(
      {
        ...chargeFixture('1', '1', '1', UNIT.GB, UNIT.GiB),
        unitConversion: { ...unitConversion(), evidence },
      },
      'CHARGE_UNIT_CONVERSION_INVALID',
      'unitConversion',
    )
  })
  it.each([
    ['0', '1'],
    ['-1', '1'],
    ['1', '0'],
    ['1', '-1'],
    ['1.5', '1'],
    ['1e3', '1'],
    ['9'.repeat(41), '1'],
    ['1', '9'.repeat(41)],
  ])('전환 계수 %s/%s의 지원 범위를 확인한다', (numerator, denominator) => {
    unknown(
      {
        ...chargeFixture('1', '1', '1', UNIT.GB, UNIT.GiB),
        unitConversion: unitConversion(UNIT.GB, UNIT.GiB, numerator, denominator),
      },
      'CHARGE_UNIT_CONVERSION_INVALID',
      'unitConversion',
    )
  })
  it('전환 근거의 단위가 사용량·단가 단위와 각각 일치해야 한다', () => {
    unknown(
      {
        ...chargeFixture('1', '1', '1', UNIT.GB, UNIT.GiB),
        unitConversion: { ...unitConversion(), toUnit: UNIT.GB },
      },
      'CHARGE_UNIT_CONVERSION_INVALID',
      'unitConversion',
    )
  })
  it('명시한 동일 단위에 불필요한 전환 근거를 다시 적용하지 않는다', () => {
    unknown(
      { ...chargeFixture(), unitConversion: unitConversion() },
      'CHARGE_UNEXPECTED_CONVERSION',
      'unitConversion',
    )
  })
  it('통화가 다르면 환율을 1로 추정하지 않는다', () => {
    unknown({ ...chargeFixture(), currency: 'KRW' }, 'CHARGE_FX_REQUIRED', 'fxConversion')
  })
  it.each([null, '', 'usd', 'US', 'USD '])('목표 통화 %s를 확인한다', (currency) => {
    unknown({ ...chargeFixture(), currency }, 'CHARGE_CURRENCY_INVALID', 'currency')
  })
  it('고정·채택한 방향의 합성 환율만 적용한다', () => {
    const result = calculateChargeAmount({
      ...chargeFixture(),
      currency: 'KRW',
      fxConversion: fxConversion(),
    })
    expect(result.cost.status === 'calculated' && result.cost.value.currency).toBe('KRW')
    expect(result.cost.status === 'calculated' && result.cost.value.amount.toString()).toBe('4200')
    expect(result.exactAmount).toEqual({ numerator: '4200', denominator: '1' })
  })
  it.each([
    { ...fxConversion(), fromCurrency: 'KRW', toCurrency: 'USD' },
    { ...fxConversion(), evidence: { ...PIN, adopted: false } },
    { ...fxConversion(), factor: { numerator: '1', denominator: '0' } },
    { ...fxConversion(), evidence: { ...PIN, revisionId: 'current' } },
  ])('방향·채택·분모가 잘못된 환율을 제한한다', (conversion) => {
    unknown(
      { ...chargeFixture(), currency: 'KRW', fxConversion: conversion },
      'CHARGE_FX_INVALID',
      'fxConversion',
    )
  })
  it('같은 통화에 환율을 다시 적용하지 않는다', () => {
    unknown(
      { ...chargeFixture(), fxConversion: fxConversion() },
      'CHARGE_UNEXPECTED_CONVERSION',
      'fxConversion',
    )
  })
  it('단위 계수와 환율을 곱한 뒤 한 번만 반올림한다', () => {
    const result = calculateChargeAmount({
      ...chargeFixture('1', '3', '1', UNIT.calibrationA, UNIT.calibrationB),
      unitConversion: unitConversion(UNIT.calibrationA, UNIT.calibrationB, '1', '3'),
      currency: 'KRW',
      fxConversion: fxConversion('7', '3'),
    })
    expect(result.exactAmount).toEqual({ numerator: '7', denominator: '3' })
    expect(result.cost.status === 'calculated' && result.cost.value.amount.toString()).toBe(
      '2.333333333333',
    )
    expect(result.rounding).toEqual({ scale: 12, mode: 'half_even' })
    expect(result.appliedConversionPins).toHaveLength(2)
    expect(
      amount({
        ...chargeFixture('1', '3', '1', UNIT.calibrationA, UNIT.calibrationB),
        unitConversion: unitConversion(UNIT.calibrationA, UNIT.calibrationB, '1', '3'),
      }),
    ).toBe('1')
  })
  it.each([
    ['1', '0.000000000001', '2', '0'],
    ['3', '0.000000000001', '2', '0.000000000002'],
    ['5', '0.000000000001', '2', '0.000000000002'],
    ['1', '-0.000000000001', '2', '0'],
    ['3', '-0.000000000001', '2', '-0.000000000002'],
    ['5', '-0.000000000001', '2', '-0.000000000002'],
  ])('12자리 경계 %s × %s ÷ %s를 %s로 half-even 반올림한다', (q, rate, per, expected) => {
    expect(amount(chargeFixture(q, rate, per))).toBe(expected)
  })
  it('안전 정수 범위 밖 금액을 BigInt로 정확하게 계산한다', () => {
    expect(amount(chargeFixture('9007199254740993', '3', '1'))).toBe('27021597764222979')
    expect(
      amount(
        chargeFixture(
          '1000000000000000000000000000000000000000',
          '1000000000000000000000000000000000000000',
          '1',
        ),
      ),
    ).toBe('1' + '0'.repeat(78))
  })
  it('외부 소수 문자열의 기존 40자 지원 범위를 유지한다', () => {
    unknown(chargeFixture('1' + '0'.repeat(40)), 'CHARGE_QUANTITY_INVALID', 'quantity.value')
    unknown(
      chargeFixture('1', '1', '1' + '0'.repeat(40)),
      'CHARGE_DENOMINATOR_INVALID',
      'rate.per.quantity',
    )
  })
  it('이미 계산한 Money의 큰 정수를 부동소수나 40자 외부 입력으로 다시 제한하지 않는다', () => {
    const f = chargeFixture('2', '1', '1')
    expect(
      amount({
        ...f,
        rate: { ...f.rate!, price: Money.of(Decimal.parse('1' + '0'.repeat(60)), 'USD') },
      }),
    ).toBe('2' + '0'.repeat(60))
  })
  it('입력과 고정 근거를 수정하지 않고 반복 산정한다', () => {
    const input = chargeFixture('1', '1', '1', UNIT.GB, UNIT.GiB)
    const f = { ...input, unitConversion: unitConversion() }
    const before = JSON.stringify(f)
    expect(calculateChargeAmount(f)).toEqual(calculateChargeAmount(f))
    expect(JSON.stringify(f)).toBe(before)
    const result = calculateChargeAmount(f)
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.appliedConversionPins)).toBe(true)
    expect(Object.isFrozen(result.appliedConversionPins[0])).toBe(true)
    expect(result.appliedConversionPins[0]).not.toBe(f.unitConversion.evidence)
  })
  it('숫자 타입을 외부 소수 문자열로 암묵 변환하지 않는다', () => {
    const f = chargeFixture()
    unknown(
      { ...f, quantity: { ...f.quantity!, value: 1000 as unknown as string } },
      'CHARGE_QUANTITY_INVALID',
      'quantity.value',
    )
    unknown(
      { ...f, rate: { ...f.rate!, per: { ...f.rate!.per!, quantity: 1000 as unknown as string } } },
      'CHARGE_DENOMINATOR_INVALID',
      'rate.per.quantity',
    )
  })
  it('40자리 정수 전환 계수를 부동소수로 변환하지 않는다', () => {
    expect(
      amount({
        ...chargeFixture('1', '1', '1', UNIT.calibrationA, UNIT.calibrationB),
        unitConversion: unitConversion(UNIT.calibrationA, UNIT.calibrationB, '9'.repeat(40), '1'),
      }),
    ).toBe('9'.repeat(40))
  })
  it('실제 0원 단가도 누락한 환율 근거를 대신하지 않는다', () => {
    unknown(
      { ...chargeFixture('1', '0', '1'), currency: 'KRW' },
      'CHARGE_FX_REQUIRED',
      'fxConversion',
    )
  })
  it('명시 단위 계수와 반대 환율 계수의 유리수 상쇄를 보존한다', () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 1000000000000000000n }),
        fc.bigInt({ min: 1n, max: 1000000000000n }),
        fc.bigInt({ min: 1n, max: 1000000000000n }),
        (quantity, numerator, denominator) => {
          const result = calculateChargeAmount({
            ...chargeFixture(quantity.toString(), '3', '3', UNIT.calibrationA, UNIT.calibrationB),
            unitConversion: unitConversion(
              UNIT.calibrationA,
              UNIT.calibrationB,
              numerator.toString(),
              denominator.toString(),
            ),
            currency: 'KRW',
            fxConversion: fxConversion(denominator.toString(), numerator.toString()),
          })
          expect(result.cost.status === 'calculated' && result.cost.value.amount.toString()).toBe(
            quantity.toString(),
          )
          expect(result.exactAmount).toEqual({ numerator: quantity.toString(), denominator: '1' })
        },
      ),
      { seed: 20261008, numRuns: 128 },
    )
  })
})
