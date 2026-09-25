import { describe, expect, it } from 'vitest'
import { percentToRatio, ratioToPercent } from '@/presentation/view-models/percent'

describe('percentToRatio', () => {
  it.each<[string, string]>([
    ['80', '0.8'],
    ['2.5', '0.025'],
    ['150', '1.5'],
    ['0', '0'],
    ['100', '1'],
    ['007', '0.07'],
  ])('백분율 %s을 비율로 바꾼다', (percent, ratio) => {
    expect(percentToRatio(percent)).toBe(ratio)
  })

  it.each(['', 'abc', '1e2', '-5', '5.', ' 5'])(
    '숫자 형식이 아닌 입력 "%s"는 그대로 전달해 입력 검사가 오류로 알리게 한다',
    (text) => {
      expect(percentToRatio(text)).toBe(text)
    },
  )
})

describe('ratioToPercent', () => {
  it.each<[string, string]>([
    ['0.8', '80'],
    ['0.025', '2.5'],
    ['1', '100'],
    ['0', '0'],
    ['0.123456789012', '12.3456789012'],
  ])('비율 %s을 백분율로 바꾼다', (ratio, percent) => {
    expect(ratioToPercent(ratio)).toBe(percent)
  })

  it('숫자 형식이 아닌 값은 그대로 표시한다', () => {
    expect(ratioToPercent('abc')).toBe('abc')
  })
})
