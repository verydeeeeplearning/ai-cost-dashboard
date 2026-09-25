import { describe, expect, it } from 'vitest'
import { billionsToTokens, tokensToBillions } from '@/presentation/view-models/token-units'

describe('토큰 단위 변환', () => {
  it.each([
    ['2', '2000000000'],
    ['2.5', '2500000000'],
    ['4.9275', '4927500000'],
    [' 10 ', '10000000000'],
  ])('B 단위 %s를 토큰 수 %s로 바꾼다', (billions, tokens) => {
    expect(billionsToTokens(billions)).toBe(tokens)
  })

  it('형식이 잘못된 입력은 그대로 전달해 입력 검사가 알리게 한다', () => {
    expect(billionsToTokens('2B')).toBe('2B')
    expect(billionsToTokens('')).toBe('')
  })

  it.each([
    ['2000000000', '2'],
    ['4927500000', '4.9275'],
    ['100000000', '0.1'],
  ])('토큰 수 %s를 B 단위 %s로 바꾼다', (tokens, billions) => {
    expect(tokensToBillions(tokens)).toBe(billions)
  })
})
