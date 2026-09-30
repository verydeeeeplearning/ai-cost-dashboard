import { describe, expect, it } from 'vitest'
import {
  decimalTextOf,
  quantizationOf,
  sameDecimal,
  shiftDecimal,
  utcDateOfSeconds,
} from '@/infrastructure/ingestion/units/source-units'

describe('수집 원문의 단위 변환(2D 7-2)', () => {
  it('지수 표기를 포함한 숫자 표기의 소수점을 옮겨, 부동소수점 오차 없이 10진 문자열로 바꾼다', () => {
    // Act and Assert: 1토큰당 센트를 100만 토큰당 USD로 바꾸면 소수점을 오른쪽으로 4자리 옮긴다.
    expect(shiftDecimal('3.7e-06', 4)).toBe('0.037')
    expect(shiftDecimal('1.7e-05', 4)).toBe('0.17')
    expect(shiftDecimal('0.000285', 4)).toBe('2.85')
    expect(shiftDecimal('2.4E+2', 0)).toBe('240')
    // 0.0001 USD 단위 정수를 USD로 바꾸면 왼쪽으로 4자리 옮긴다.
    expect(shiftDecimal('1500', -4)).toBe('0.15')
    expect(shiftDecimal('0.00000060', 0)).toBe('0.0000006')
    expect(shiftDecimal('0', 4)).toBe('0')
  })

  it('숫자가 아닌 표기와 한도를 넘는 지수는 null이다', () => {
    // Act and Assert
    expect(shiftDecimal('', 0)).toBeNull()
    expect(shiftDecimal('1,000', 0)).toBeNull()
    expect(shiftDecimal('$1', 0)).toBeNull()
    expect(shiftDecimal('1e999', 0)).toBeNull()
  })

  it('지수 표기만 10진 표기로 바꾸고, 다른 표기는 원문 그대로 둔다', () => {
    // Act and Assert
    expect(decimalTextOf('7.5e-05')).toBe('0.000075')
    expect(decimalTextOf('5.0')).toBe('5.0')
    expect(decimalTextOf('0.0033000000')).toBe('0.0033000000')
    expect(decimalTextOf('abc')).toBeNull()
  })

  it('같은 값의 다른 표기를 같다고 판단한다', () => {
    // Act and Assert
    expect(sameDecimal('0.30', '0.3')).toBe(true)
    expect(sameDecimal('0.3', '0.31')).toBe(false)
    expect(sameDecimal('x', 'x')).toBe(false)
  })

  it('양자화 표기를 시장 차원의 형식으로 바꾸고, 표기가 없으면 null이다', () => {
    // Act and Assert
    expect(quantizationOf('FP16/8 (weights only)')).toBe('fp16-8-weights-only')
    expect(quantizationOf('mixed: fp8/fp4')).toBe('mixed-fp8-fp4')
    expect(quantizationOf('bfloat16')).toBe('bfloat16')
    expect(quantizationOf(null)).toBeNull()
    expect(quantizationOf('   ')).toBeNull()
  })

  it('UNIX 초를 UTC 날짜로 바꾼다', () => {
    // Act and Assert
    expect(utcDateOfSeconds('1790897013')).toBe('2026-10-01')
    expect(utcDateOfSeconds('')).toBeNull()
  })
})
