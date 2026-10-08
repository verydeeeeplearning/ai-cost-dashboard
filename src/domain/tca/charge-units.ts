import { assertEnterpriseUuid } from '@/domain/enterprise/context'
import {
  decimalRational,
  multiplyRational,
  rational,
  roundRational12,
  type Rational,
} from '@/domain/enterprise/discount-factor'
import { MAX_DECIMAL_TEXT_LENGTH } from '@/domain/value-objects/decimal'
import { Money, isCurrencyCode } from '@/domain/value-objects/money'
import {
  calculatedCost,
  unknownCost,
  type CalculatedCost,
  type UnknownCost,
} from '@/domain/value-objects/cost-value'

/** 단위 ID와 차원은 원문 또는 채택한 정의에서 명시한다. 별칭을 자동 정규화하지 않는다. */
export interface ChargeUnit {
  readonly id: string
  readonly dimension: string
}
export interface ChargeConversionPin {
  readonly revisionId: string
  readonly payloadHash: string
  readonly adopted: boolean
}
export interface ChargeRationalFactor {
  readonly numerator: string
  readonly denominator: string
}
export interface ChargeUnitConversion {
  readonly fromUnit: ChargeUnit
  readonly toUnit: ChargeUnit
  readonly factor: ChargeRationalFactor
  readonly evidence: ChargeConversionPin
}
export interface ChargeFxConversion {
  readonly fromCurrency: string
  readonly toCurrency: string
  readonly factor: ChargeRationalFactor
  readonly evidence: ChargeConversionPin
}
export interface ChargeAmountInput {
  readonly quantity: { readonly value: string; readonly unit: ChargeUnit | null } | null
  readonly rate: {
    readonly price: Money | null
    readonly per: { readonly quantity: string; readonly unit: ChargeUnit | null } | null
  } | null
  readonly currency: string | null
  readonly unitConversion: ChargeUnitConversion | null
  readonly fxConversion: ChargeFxConversion | null
}
export interface ChargeAmountResult {
  readonly cost: CalculatedCost | UnknownCost
  readonly exactAmount: ChargeRationalFactor | null
  readonly rounding: { readonly scale: 12; readonly mode: 'half_even' }
  readonly appliedConversionPins: readonly ChargeConversionPin[]
}

export type ChargeFailure =
  | 'CHARGE_QUANTITY_MISSING'
  | 'CHARGE_RATE_MISSING'
  | 'CHARGE_QUANTITY_INVALID'
  | 'CHARGE_DENOMINATOR_INVALID'
  | 'CHARGE_UNIT_INVALID'
  | 'CHARGE_DIMENSION_MISMATCH'
  | 'CHARGE_CURRENCY_INVALID'
  | 'CHARGE_UNIT_CONVERSION_REQUIRED'
  | 'CHARGE_UNIT_CONVERSION_INVALID'
  | 'CHARGE_FX_REQUIRED'
  | 'CHARGE_FX_INVALID'
  | 'CHARGE_UNEXPECTED_CONVERSION'

const rounding = Object.freeze({ scale: 12, mode: 'half_even' } as const)

/** 외부 소수와 정수 계수는 기존 입력의 40자 한도를 따른다. BigInt 계산에는 부동소수 overflow가 없다. */
export const CHARGE_UNIT_SUPPORT = Object.freeze({
  maxDecimalTextLength: MAX_DECIMAL_TEXT_LENGTH,
  maxFactorIntegerDigits: MAX_DECIMAL_TEXT_LENGTH,
  maxUnitTextLength: 200,
  rounding,
})

function unknown(reason: ChargeFailure, field: string): ChargeAmountResult {
  return Object.freeze({
    cost: unknownCost(reason, [field]),
    exactAmount: null,
    rounding,
    appliedConversionPins: Object.freeze([]),
  })
}
function validUnit(unit: ChargeUnit | null): unit is ChargeUnit {
  return (
    unit !== null &&
    typeof unit === 'object' &&
    [unit.id, unit.dimension].every(
      (value) =>
        typeof value === 'string' &&
        value.length > 0 &&
        value.length <= CHARGE_UNIT_SUPPORT.maxUnitTextLength &&
        value.trim() === value &&
        !/[\u0000-\u001f\u007f]/.test(value),
    )
  )
}
function sameUnit(a: ChargeUnit, b: ChargeUnit): boolean {
  return a.id === b.id && a.dimension === b.dimension
}
function fixedAdoptedPin(pin: ChargeConversionPin): boolean {
  if (
    !pin ||
    pin.adopted !== true ||
    typeof pin.payloadHash !== 'string' ||
    !/^[a-f0-9]{64}$/.test(pin.payloadHash)
  )
    return false
  try {
    assertEnterpriseUuid(pin.revisionId)
    return true
  } catch {
    return false
  }
}
function positiveFactor(factor: ChargeRationalFactor): Rational | null {
  if (
    !factor ||
    ![factor.numerator, factor.denominator].every(
      (value) =>
        typeof value === 'string' &&
        value.length <= CHARGE_UNIT_SUPPORT.maxFactorIntegerDigits &&
        /^[0-9]+$/.test(value),
    )
  )
    return null
  const numerator = BigInt(factor.numerator),
    denominator = BigInt(factor.denominator)
  return numerator > 0n && denominator > 0n ? rational(numerator, denominator) : null
}
function parsedDecimal(value: string): Rational | null {
  if (typeof value !== 'string') return null
  try {
    return decimalRational(value)
  } catch {
    return null
  }
}

/**
 * 조회한 고정 근거와 채택 상태는 호출자가 검증한다. 이 leaf는 방향·단위·계수·고정 ID를 검사한다.
 * 사용량을 단가 단위로 전환하고, 명시 분모로 나누고, 단가와 명시 환율을 곱한 뒤 한 번 반올림한다.
 */
export function calculateChargeAmount(input: ChargeAmountInput): ChargeAmountResult {
  if (input.quantity === null) return unknown('CHARGE_QUANTITY_MISSING', 'quantity')
  if (input.rate === null) return unknown('CHARGE_RATE_MISSING', 'rate')
  if (!(input.rate.price instanceof Money)) return unknown('CHARGE_RATE_MISSING', 'rate.price')
  if (input.currency === null || !isCurrencyCode(input.currency))
    return unknown('CHARGE_CURRENCY_INVALID', 'currency')
  const quantity = parsedDecimal(input.quantity.value)
  if (quantity === null || quantity.numerator < 0n)
    return unknown('CHARGE_QUANTITY_INVALID', 'quantity.value')
  if (input.rate.per === null) return unknown('CHARGE_DENOMINATOR_INVALID', 'rate.per')
  const per = parsedDecimal(input.rate.per.quantity)
  if (per === null || per.numerator <= 0n)
    return unknown('CHARGE_DENOMINATOR_INVALID', 'rate.per.quantity')
  if (!validUnit(input.quantity.unit)) return unknown('CHARGE_UNIT_INVALID', 'quantity.unit')
  if (!validUnit(input.rate.per.unit)) return unknown('CHARGE_UNIT_INVALID', 'rate.per.unit')
  if (input.quantity.unit.dimension !== input.rate.per.unit.dimension)
    return unknown('CHARGE_DIMENSION_MISMATCH', 'rate.per.unit.dimension')

  let unitFactor = rational(1n),
    fxFactor = rational(1n)
  const pins: ChargeConversionPin[] = []
  if (sameUnit(input.quantity.unit, input.rate.per.unit)) {
    if (input.unitConversion !== null)
      return unknown('CHARGE_UNEXPECTED_CONVERSION', 'unitConversion')
  } else {
    if (input.unitConversion === null)
      return unknown('CHARGE_UNIT_CONVERSION_REQUIRED', 'unitConversion')
    const conversion = input.unitConversion
    const factor = positiveFactor(conversion.factor)
    if (
      !validUnit(conversion.fromUnit) ||
      !validUnit(conversion.toUnit) ||
      !sameUnit(input.quantity.unit, conversion.fromUnit) ||
      !sameUnit(input.rate.per.unit, conversion.toUnit) ||
      !fixedAdoptedPin(conversion.evidence) ||
      factor === null
    )
      return unknown('CHARGE_UNIT_CONVERSION_INVALID', 'unitConversion')
    unitFactor = factor
    pins.push(conversion.evidence)
  }
  if (input.rate.price.currency === input.currency) {
    if (input.fxConversion !== null) return unknown('CHARGE_UNEXPECTED_CONVERSION', 'fxConversion')
  } else {
    if (input.fxConversion === null) return unknown('CHARGE_FX_REQUIRED', 'fxConversion')
    const conversion = input.fxConversion
    const factor = positiveFactor(conversion.factor)
    if (
      conversion.fromCurrency !== input.rate.price.currency ||
      conversion.toCurrency !== input.currency ||
      !fixedAdoptedPin(conversion.evidence) ||
      factor === null
    )
      return unknown('CHARGE_FX_INVALID', 'fxConversion')
    fxFactor = factor
    pins.push(conversion.evidence)
  }
  const exact = multiplyRational(
    multiplyRational(
      multiplyRational(quantity, unitFactor),
      rational(per.denominator, per.numerator),
    ),
    multiplyRational(decimalRational(input.rate.price.amount), fxFactor),
  )
  return Object.freeze({
    cost: calculatedCost(Money.of(roundRational12(exact), input.currency)),
    exactAmount: Object.freeze({
      numerator: exact.numerator.toString(),
      denominator: exact.denominator.toString(),
    }),
    rounding,
    appliedConversionPins: Object.freeze(pins.map((pin) => Object.freeze({ ...pin }))),
  })
}
