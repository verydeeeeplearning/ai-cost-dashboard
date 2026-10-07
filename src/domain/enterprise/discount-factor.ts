import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import { assertEnterpriseTimestamp, parseEnterpriseDecimal } from './context'

/** 기술지원 정책 v1입니다. 사업 할인율·기업 기본값을 뜻하지 않습니다. */
export const DISCOUNT_SUPPORT_V1 = Object.freeze({
  maxFlows: 10000,
  maxPeriodIndex: 1200,
  maxDatedDays: 36500,
  maxDistinctDatedDays: 1200,
  internalDigits: 48,
  maxRootIterations: 512,
  maxAbsoluteAmount: '1000000000000000000000000',
  minimumRate: '-0.9',
  maximumRate: '1',
})

interface PolicyBase {
  readonly version: 1
  readonly rate: string | null
  readonly allowNegativeRate: boolean
}
export type DiscountPolicy =
  | (PolicyBase & { readonly kind: 'periodic_discrete' })
  | (PolicyBase & {
      readonly kind: 'dated_effective_annual'
      readonly originDate: string
      readonly dayCount: 'actual_365_fixed'
      readonly timeZone: 'UTC'
    })

export interface Rational {
  readonly numerator: bigint
  readonly denominator: bigint
}
export interface RationalInterval {
  readonly lower: Rational
  readonly upper: Rational
}
export type DiscountFailure =
  | 'MISSING_DISCOUNT_RATE'
  | 'INVALID_DISCOUNT_BASE'
  | 'NEGATIVE_RATE_NOT_ADOPTED'
  | 'DISCOUNT_SUPPORT_LIMIT'
  | 'UNSUPPORTED_DISCOUNT_POLICY'
  | 'UNSUPPORTED_DISCOUNT_TIME'
  | 'DISCOUNT_PRECISION_FAILED'
export type DiscountResult =
  | { readonly status: 'calculated'; readonly interval: RationalInterval }
  | { readonly status: 'unknown'; readonly reasonCode: DiscountFailure }
const scale = 10n ** 12n

export function rational(numerator: bigint, denominator = 1n): Rational {
  if (denominator === 0n) throw new InvalidInputError('denominator', '유리수 분모는 0일 수 없다.')
  if (denominator < 0n) {
    numerator = -numerator
    denominator = -denominator
  }
  let a = numerator < 0n ? -numerator : numerator,
    b = denominator
  while (b !== 0n) {
    const remainder = a % b
    a = b
    b = remainder
  }
  return { numerator: numerator / a, denominator: denominator / a }
}

/** 외부 문자열은 입력 길이를 검사하고 이미 산정한 Decimal은 집계로 늘어난 자릿수를 보존합니다. */
export function decimalRational(value: string | Decimal): Rational {
  const normalized = (typeof value === 'string' ? parseEnterpriseDecimal(value) : value).toString()
  const negative = normalized.startsWith('-'),
    unsigned = negative ? normalized.slice(1) : normalized
  const [whole = '0', fraction = ''] = unsigned.split('.')
  return rational((negative ? -1n : 1n) * BigInt(whole + fraction), 10n ** BigInt(fraction.length))
}
export function addRational(a: Rational, b: Rational): Rational {
  return rational(
    a.numerator * b.denominator + b.numerator * a.denominator,
    a.denominator * b.denominator,
  )
}
export function multiplyRational(a: Rational, b: Rational): Rational {
  return rational(a.numerator * b.numerator, a.denominator * b.denominator)
}

/** 마지막 소수 12자리에서 half-even을 한 번만 적용합니다. */
export function roundRational12(value: Rational): Decimal {
  const negative = value.numerator < 0n
  const scaled = (negative ? -value.numerator : value.numerator) * scale
  let units = scaled / value.denominator
  const twiceRemainder = (scaled % value.denominator) * 2n
  if (
    twiceRemainder > value.denominator ||
    (twiceRemainder === value.denominator && units % 2n !== 0n)
  )
    units += 1n
  const text = `${negative && units !== 0n ? '-' : ''}${units / scale}.${(units % scale).toString().padStart(12, '0')}`
  return Decimal.parse(text)
}

function exactPower(base: Rational, exponent: number): Rational {
  return rational(base.numerator ** BigInt(exponent), base.denominator ** BigInt(exponent))
}

/** 유효 일수는 UTC의 실제 온전한 날짜 차이입니다. 시각의 부분 일수는 이 정책에서 지원하지 않습니다. */
export function actual365FixedDays(originDate: string, at: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(originDate)) return null
  try {
    assertEnterpriseTimestamp(`${originDate}T00:00:00Z`, 'originDate')
    assertEnterpriseTimestamp(at, 'at')
  } catch {
    return null
  }
  const milliseconds = Date.parse(at) - Date.parse(`${originDate}T00:00:00Z`)
  const day = 86400000
  return milliseconds % day === 0 ? milliseconds / day : null
}

function rootInterval(
  target: Rational,
  degree: number,
  iterations: number,
): RationalInterval | null {
  const precisionScale = 10n ** BigInt(DISCOUNT_SUPPORT_V1.internalDigits)
  const numerator = target.numerator * precisionScale ** BigInt(degree)
  const floorTarget = numerator / target.denominator
  const upperBits = Math.ceil(floorTarget.toString(2).length / degree)
  let lower = 0n,
    upper = 1n << BigInt(upperBits)
  let steps = 0
  while (upper - lower > 1n && steps < iterations) {
    const middle = (lower + upper) / 2n
    if (middle ** BigInt(degree) <= floorTarget) lower = middle
    else upper = middle
    steps++
  }
  if (upper - lower > 1n) return null
  const exact = lower ** BigInt(degree) * target.denominator === numerator
  return {
    lower: rational(lower, precisionScale),
    upper: rational(exact ? lower : upper, precisionScale),
  }
}

/** 순수 계산에서도 미지원 정책을 기존 정책으로 바꿔 계산하지 않습니다. */
export function discountInterval(
  policy: DiscountPolicy,
  time: { readonly periodIndex?: number; readonly at: string },
  options: { readonly maxRootIterations?: number } = {},
): DiscountResult {
  const unknown = (reasonCode: DiscountFailure): DiscountResult => ({
    status: 'unknown',
    reasonCode,
  })
  if (
    policy.version !== 1 ||
    !['periodic_discrete', 'dated_effective_annual'].includes(policy.kind)
  )
    return unknown('UNSUPPORTED_DISCOUNT_POLICY')
  if (policy.rate === null) return unknown('MISSING_DISCOUNT_RATE')
  const rate = parseEnterpriseDecimal(policy.rate, 'rate')
  if (rate.compare(Decimal.fromInteger(-1)) <= 0) return unknown('INVALID_DISCOUNT_BASE')
  if (rate.isNegative() && !policy.allowNegativeRate) return unknown('NEGATIVE_RATE_NOT_ADOPTED')
  if (
    rate.compare(Decimal.parse(DISCOUNT_SUPPORT_V1.minimumRate)) < 0 ||
    rate.compare(Decimal.parse(DISCOUNT_SUPPORT_V1.maximumRate)) > 0
  )
    return unknown('DISCOUNT_SUPPORT_LIMIT')
  const base = addRational(rational(1n), decimalRational(rate.toString()))
  const inverse = rational(base.denominator, base.numerator)
  if (policy.kind === 'periodic_discrete') {
    const period = time.periodIndex
    if (period === undefined || !Number.isSafeInteger(period) || period < 0)
      return unknown('UNSUPPORTED_DISCOUNT_TIME')
    if (period > DISCOUNT_SUPPORT_V1.maxPeriodIndex) return unknown('DISCOUNT_SUPPORT_LIMIT')
    const factor = exactPower(inverse, period)
    return { status: 'calculated', interval: { lower: factor, upper: factor } }
  }
  if (policy.dayCount !== 'actual_365_fixed' || policy.timeZone !== 'UTC')
    return unknown('UNSUPPORTED_DISCOUNT_POLICY')
  const days = actual365FixedDays(policy.originDate, time.at)
  if (days === null || days < 0) return unknown('UNSUPPORTED_DISCOUNT_TIME')
  if (days > DISCOUNT_SUPPORT_V1.maxDatedDays) return unknown('DISCOUNT_SUPPORT_LIMIT')
  const years = Math.floor(days / 365),
    remainder = days % 365
  const integer = exactPower(inverse, years)
  if (remainder === 0) return { status: 'calculated', interval: { lower: integer, upper: integer } }
  const iterations = options.maxRootIterations ?? DISCOUNT_SUPPORT_V1.maxRootIterations
  if (
    !Number.isSafeInteger(iterations) ||
    iterations < 0 ||
    iterations > DISCOUNT_SUPPORT_V1.maxRootIterations
  )
    return unknown('DISCOUNT_SUPPORT_LIMIT')
  const fraction = rootInterval(exactPower(inverse, remainder), 365, iterations)
  if (fraction === null) return unknown('DISCOUNT_PRECISION_FAILED')
  return {
    status: 'calculated',
    interval: {
      lower: multiplyRational(integer, fraction.lower),
      upper: multiplyRational(integer, fraction.upper),
    },
  }
}
