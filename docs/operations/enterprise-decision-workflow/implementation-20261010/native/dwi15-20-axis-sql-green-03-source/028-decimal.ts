import {
  DivisionByZeroError,
  InvalidArgumentError,
  InvalidDecimalError,
} from '@/domain/errors/domain-error'
import type { Comparison } from './comparison'

/** 소수점 이하 자릿수의 상한이다. 입력 검사와 화면의 자릿수 안내도 같은 상한을 사용한다. */
export const DECIMAL_SCALE = 12
/** 기준정보·저장 입력·공유 링크에서 허용하는 10진 문자열의 최대 길이다. */
export const MAX_DECIMAL_TEXT_LENGTH = 40
const SCALE = DECIMAL_SCALE
const UNITS_PER_ONE = 10n ** BigInt(SCALE)
const DECIMAL_PATTERN = new RegExp(String.raw`^(-?)(\d+)(?:\.(\d{1,${SCALE}}))?$`)

/**
 * 소수점 이하 12자리까지 표현하는 불변 10진수다.
 * 값을 10^-12 단위의 BigInt 정수로 보관하므로, 덧셈과 뺄셈에서 오차가 발생하지 않는다.
 * 곱셈과 나눗셈 결과는 소수점 이하 12자리에서 half-even 규칙으로 반올림한다.
 */
export class Decimal {
  static readonly ZERO = new Decimal(0n)
  static readonly ONE = new Decimal(UNITS_PER_ONE)

  private readonly units: bigint

  private constructor(units: bigint) {
    this.units = units
  }

  /** '-12.5' 형식의 문자열만 허용한다. 지수 표기, 부호 '+', 자릿수 구분 쉼표는 거부한다. */
  static parse(text: string): Decimal {
    const match = DECIMAL_PATTERN.exec(text)
    if (match === null) {
      throw new InvalidDecimalError(text)
    }
    const [, sign = '', integerDigits = '0', fractionDigits = ''] = match
    const magnitude =
      BigInt(integerDigits) * UNITS_PER_ONE + BigInt(fractionDigits.padEnd(SCALE, '0'))
    return new Decimal(sign === '-' ? -magnitude : magnitude)
  }

  static fromInteger(value: number | bigint): Decimal {
    if (typeof value === 'number' && !Number.isSafeInteger(value)) {
      throw new InvalidDecimalError(String(value))
    }
    return new Decimal(BigInt(value) * UNITS_PER_ONE)
  }

  plus(other: Decimal): Decimal {
    return new Decimal(this.units + other.units)
  }

  minus(other: Decimal): Decimal {
    return new Decimal(this.units - other.units)
  }

  times(other: Decimal): Decimal {
    return new Decimal(divideHalfEven(this.units * other.units, UNITS_PER_ONE))
  }

  dividedBy(divisor: Decimal): Decimal {
    if (divisor.units === 0n) {
      throw new DivisionByZeroError()
    }
    return new Decimal(divideHalfEven(this.units * UNITS_PER_ONE, divisor.units))
  }

  /** 이 값 이상인 가장 작은 정수를 반환한다. */
  ceil(): Decimal {
    const remainder = this.units % UNITS_PER_ONE
    if (remainder === 0n) {
      return this
    }
    const truncated = this.units - remainder
    return new Decimal(this.units > 0n ? truncated + UNITS_PER_ONE : truncated)
  }

  /** 이 값 이하인 가장 큰 정수를 반환한다. */
  floor(): Decimal {
    const remainder = this.units % UNITS_PER_ONE
    if (remainder === 0n) {
      return this
    }
    const truncated = this.units - remainder
    return new Decimal(this.units < 0n ? truncated - UNITS_PER_ONE : truncated)
  }

  compare(other: Decimal): Comparison {
    if (this.units === other.units) {
      return 0
    }
    return this.units < other.units ? -1 : 1
  }

  equals(other: Decimal): boolean {
    return this.units === other.units
  }

  isZero(): boolean {
    return this.units === 0n
  }

  isNegative(): boolean {
    return this.units < 0n
  }

  isPositive(): boolean {
    return this.units > 0n
  }

  isInteger(): boolean {
    return this.units % UNITS_PER_ONE === 0n
  }

  /**
   * 표시용 문자열을 만든다. 계산용 half-even 규칙과 달리, 정확한 중간값은 0에서 먼 쪽으로 반올림한다.
   * 따라서 이 결과를 다시 계산 입력으로 사용하지 않는다.
   */
  toFixed(fractionDigits: number): string {
    if (!Number.isInteger(fractionDigits) || fractionDigits < 0 || fractionDigits > SCALE) {
      throw new InvalidArgumentError(
        `표시 자릿수는 0 이상 ${SCALE} 이하의 정수여야 한다: ${fractionDigits}`,
      )
    }
    const step = 10n ** BigInt(SCALE - fractionDigits)
    const magnitude = absolute(this.units)
    const rounded = (magnitude + step / 2n) / step
    const text = formatFixed(rounded, fractionDigits)
    return this.units < 0n && rounded !== 0n ? `-${text}` : text
  }

  /** 후행 0을 제거한 정규 문자열이다. 직렬화와 근거 기록에 사용한다. */
  toString(): string {
    const text = formatFixed(absolute(this.units), SCALE).replace(/\.?0+$/, '')
    return this.units < 0n ? `-${text}` : text
  }

  /** JSON 직렬화에도 정규 문자열을 사용한다. 내부의 BigInt 값은 JSON으로 직렬화할 수 없기 때문이다. */
  toJSON(): string {
    return this.toString()
  }
}

function divideHalfEven(numerator: bigint, denominator: bigint): bigint {
  const quotient = numerator / denominator
  const remainder = numerator % denominator
  if (remainder === 0n) {
    return quotient
  }
  const twiceRemainder = absolute(remainder) * 2n
  const divisor = absolute(denominator)
  const roundsAwayFromZero =
    twiceRemainder > divisor || (twiceRemainder === divisor && quotient % 2n !== 0n)
  if (!roundsAwayFromZero) {
    return quotient
  }
  const resultIsNegative = numerator < 0n !== denominator < 0n
  return resultIsNegative ? quotient - 1n : quotient + 1n
}

function absolute(value: bigint): bigint {
  return value < 0n ? -value : value
}

function formatFixed(magnitude: bigint, fractionDigits: number): string {
  if (fractionDigits === 0) {
    return magnitude.toString()
  }
  const factor = 10n ** BigInt(fractionDigits)
  const fraction = (magnitude % factor).toString().padStart(fractionDigits, '0')
  return `${magnitude / factor}.${fraction}`
}
