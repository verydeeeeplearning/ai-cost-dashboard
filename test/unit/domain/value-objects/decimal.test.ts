import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  DivisionByZeroError,
  InvalidArgumentError,
  InvalidDecimalError,
} from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import { captureError } from '../../../support/capture-error'
import { d } from '../../../support/values'

const UNITS_PER_ONE = 10n ** 12n

// 소수점 이하 12자리를 모두 채운 문자열을 만들어 parse의 후행 0 처리도 함께 검증한다.
function unitsToText(units: bigint): string {
  const negative = units < 0n
  const magnitude = negative ? -units : units
  const integer = magnitude / UNITS_PER_ONE
  const fraction = (magnitude % UNITS_PER_ONE).toString().padStart(12, '0')
  return `${negative ? '-' : ''}${integer}.${fraction}`
}

const decimalArbitrary = fc
  .bigInt({ min: -(10n ** 30n), max: 10n ** 30n })
  .map((units) => Decimal.parse(unitsToText(units)))

describe('Decimal', () => {
  describe('parse', () => {
    it.each([
      ['0.435', '0.435'],
      ['-12.5', '-12.5'],
      ['1000000', '1000000'],
      ['0', '0'],
      ['-0', '0'],
      ['1.500', '1.5'],
      ['007', '7'],
      ['0.000000000001', '0.000000000001'],
      [
        '123456789012345678901234567890.123456789012',
        '123456789012345678901234567890.123456789012',
      ],
    ])('parse(%s) = %s', (input, expected) => {
      // Act
      const value = Decimal.parse(input)

      // Assert
      expect(value.toString()).toBe(expected)
    })

    it.each(['1e3', 'abc', '', ' 1', '1 ', '1.', '.5', '+1', '1,000', '--1', 'NaN', 'Infinity'])(
      '잘못된 형식 %j 입력을 거부한다',
      (input) => {
        expect(() => Decimal.parse(input)).toThrow(InvalidDecimalError)
      },
    )

    it('소수점 이하 13자리 이상은 정밀도를 잃으므로 거부한다', () => {
      expect(() => Decimal.parse('0.1234567890123')).toThrow(InvalidDecimalError)
      expect(() => Decimal.parse('1.0000000000000')).toThrow(InvalidDecimalError)
    })

    it('형식 오류는 INVALID_DECIMAL 코드를 가진다', () => {
      // Act
      const error = captureError(() => Decimal.parse('1e3'))

      // Assert
      expect(error).toBeInstanceOf(InvalidDecimalError)
      expect((error as InvalidDecimalError).code).toBe('INVALID_DECIMAL')
    })
  })

  describe('fromInteger', () => {
    it('정수와 BigInt를 변환한다', () => {
      expect(Decimal.fromInteger(730).toString()).toBe('730')
      expect(Decimal.fromInteger(-12).toString()).toBe('-12')
      expect(Decimal.fromInteger(10n ** 20n).toString()).toBe('100000000000000000000')
    })

    it.each([1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])(
      '안전한 정수가 아닌 값을 거부한다: %s',
      (input) => {
        expect(() => Decimal.fromInteger(input)).toThrow(InvalidDecimalError)
      },
    )
  })

  describe('사칙연산', () => {
    it('0.1과 0.2를 더하면 정확히 0.3이다', () => {
      expect(d('0.1').plus(d('0.2')).toString()).toBe('0.3')
    })

    it('뺄셈 결과는 음수가 될 수 있다', () => {
      expect(d('1').minus(d('2.5')).toString()).toBe('-1.5')
    })

    it('곱셈은 소수 자릿수를 잃지 않는다', () => {
      expect(d('0.435').times(d('2500000')).toString()).toBe('1087500')
      expect(d('1.28').times(d('730')).toString()).toBe('934.4')
      expect(d('-0.5').times(d('0.5')).toString()).toBe('-0.25')
    })

    it('나눗셈 결과는 소수점 이하 12자리에서 끊는다', () => {
      expect(d('1').dividedBy(d('3')).toString()).toBe('0.333333333333')
      expect(d('2').dividedBy(d('3')).toString()).toBe('0.666666666667')
      expect(d('-2').dividedBy(d('3')).toString()).toBe('-0.666666666667')
      expect(d('37.674').dividedBy(d('1.2')).toString()).toBe('31.395')
    })

    it('나눗셈의 정확한 중간값은 half-even 규칙으로 짝수 쪽에 맞춘다', () => {
      expect(d('0.000000000001').dividedBy(d('2')).toString()).toBe('0')
      expect(d('0.000000000003').dividedBy(d('2')).toString()).toBe('0.000000000002')
      expect(d('0.000000000005').dividedBy(d('2')).toString()).toBe('0.000000000002')
      expect(d('-0.000000000003').dividedBy(d('2')).toString()).toBe('-0.000000000002')
      expect(d('0.000000000003').dividedBy(d('-2')).toString()).toBe('-0.000000000002')
    })

    it('곱셈의 정확한 중간값도 half-even 규칙으로 짝수 쪽에 맞춘다', () => {
      expect(d('0.000001').times(d('0.0000005')).toString()).toBe('0')
      expect(d('0.000001').times(d('0.0000015')).toString()).toBe('0.000000000002')
      expect(d('0.000001').times(d('0.0000025')).toString()).toBe('0.000000000002')
    })

    it('0으로 나누면 DivisionByZeroError가 발생한다', () => {
      // Act
      const error = captureError(() => d('1').dividedBy(Decimal.ZERO))

      // Assert
      expect(error).toBeInstanceOf(DivisionByZeroError)
      expect((error as DivisionByZeroError).code).toBe('DIVISION_BY_ZERO')
    })
  })

  describe('ceil', () => {
    it.each([
      ['31.395', '32'],
      ['1.2', '2'],
      ['3', '3'],
      ['0.000000000001', '1'],
      ['-1.2', '-1'],
      ['-0.5', '0'],
      ['0', '0'],
    ])('ceil(%s) = %s', (input, expected) => {
      expect(d(input).ceil().toString()).toBe(expected)
    })
  })

  describe('floor', () => {
    it.each([
      ['1.2', '1'],
      ['3', '3'],
      ['-1.2', '-2'],
      ['-0.5', '-1'],
      ['0.999999999999', '0'],
      ['0', '0'],
    ])('floor(%s) = %s', (input, expected) => {
      expect(d(input).floor().toString()).toBe(expected)
    })
  })

  describe('비교', () => {
    it('자릿수 표기와 관계없이 값으로 비교한다', () => {
      expect(d('1.5').compare(d('1.50'))).toBe(0)
      expect(d('1.5').equals(d('1.500'))).toBe(true)
      expect(d('-2').compare(d('1'))).toBe(-1)
      expect(d('10').compare(d('9.999999999999'))).toBe(1)
    })

    it('부호와 0 여부를 판단한다', () => {
      expect(d('0').isZero()).toBe(true)
      expect(d('-0.000000000001').isNegative()).toBe(true)
      expect(d('0.000000000001').isPositive()).toBe(true)
      expect(Decimal.ZERO.isNegative()).toBe(false)
      expect(Decimal.ZERO.isPositive()).toBe(false)
    })

    it('정수 여부를 판단한다', () => {
      expect(d('16').isInteger()).toBe(true)
      expect(d('-3').isInteger()).toBe(true)
      expect(d('0').isInteger()).toBe(true)
      expect(d('1.5').isInteger()).toBe(false)
      expect(d('-0.000000000001').isInteger()).toBe(false)
    })
  })

  describe('toFixed', () => {
    it.each([
      ['3', 2, '3.00'],
      ['1.005', 2, '1.01'],
      ['0.125', 2, '0.13'],
      ['2.5', 0, '3'],
      ['-2.5', 0, '-3'],
      ['-0.001', 2, '0.00'],
      ['22400.456', 1, '22400.5'],
      ['0.000000000001', 12, '0.000000000001'],
    ])('toFixed(%s, %i) = %s', (input, digits, expected) => {
      expect(d(input).toFixed(digits)).toBe(expected)
    })

    it.each([-1, 13, 1.5])('범위를 벗어난 표시 자릿수를 거부한다: %s', (digits) => {
      expect(() => d('1').toFixed(digits)).toThrow(InvalidArgumentError)
    })
  })

  describe('JSON 직렬화', () => {
    it('JSON 직렬화는 정규 문자열을 사용한다', () => {
      expect(JSON.stringify({ amount: d('1.500') })).toBe('{"amount":"1.5"}')
    })
  })

  describe('상수', () => {
    it('ZERO와 ONE을 제공한다', () => {
      expect(Decimal.ZERO.toString()).toBe('0')
      expect(Decimal.ONE.toString()).toBe('1')
    })
  })

  describe('속성 기반 검증', () => {
    it('a + b - b = a', () => {
      fc.assert(
        fc.property(decimalArbitrary, decimalArbitrary, (a, b) => a.plus(b).minus(b).equals(a)),
      )
    })

    it('덧셈과 곱셈은 교환법칙을 만족한다', () => {
      fc.assert(
        fc.property(
          decimalArbitrary,
          decimalArbitrary,
          (a, b) => a.plus(b).equals(b.plus(a)) && a.times(b).equals(b.times(a)),
        ),
      )
    })

    it('toString 결과를 다시 해석하면 같은 값이다', () => {
      fc.assert(fc.property(decimalArbitrary, (a) => Decimal.parse(a.toString()).equals(a)))
    })

    it('1을 곱하거나 1로 나누면 값이 변하지 않는다', () => {
      fc.assert(
        fc.property(
          decimalArbitrary,
          (a) => a.times(Decimal.ONE).equals(a) && a.dividedBy(Decimal.ONE).equals(a),
        ),
      )
    })

    it('올림 결과는 원래 값 이상이고 원래 값과의 차이는 1 미만이다', () => {
      fc.assert(
        fc.property(decimalArbitrary, (a) => {
          const difference = a.ceil().minus(a)
          return !difference.isNegative() && difference.compare(Decimal.ONE) < 0
        }),
      )
    })
  })
})
