import { describe, expect, it } from 'vitest'
import { compactDecimalText } from '@/presentation/view-models/decimal-text'

describe('compactDecimalText', () => {
  it.each<[string, string]>([
    ['1,355.05', '1355.05'],
    [' 1 400 ', '1400'],
    ['1400', '1400'],
    ['', ''],
  ])('자릿수 구분 쉼표와 공백을 지운다: %s', (text, expected) => {
    expect(compactDecimalText(text)).toBe(expected)
  })
})
