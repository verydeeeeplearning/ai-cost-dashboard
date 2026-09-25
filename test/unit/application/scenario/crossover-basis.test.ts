import { describe, expect, it } from 'vitest'
import { logSpacedTokens } from '@/application/scenario/crossover-basis'
import { d } from '../../../support/values'

const texts = (values: readonly { toString(): string }[]) => values.map((value) => value.toString())

describe('logSpacedTokens', () => {
  it('범위를 로그 간격으로 나누고 양 끝을 포함한다', () => {
    expect(texts(logSpacedTokens(d('1000000000'), d('300000000000'), 3))).toEqual([
      '1000000000',
      '17320508076',
      '300000000000',
    ])
  })

  it('표본이 2개이면 범위의 양 끝만 사용한다', () => {
    expect(texts(logSpacedTokens(d('10'), d('1000'), 2))).toEqual(['10', '1000'])
  })

  it('정수로 반올림해 같아진 표본은 한 번만 사용한다', () => {
    expect(texts(logSpacedTokens(d('1'), d('3'), 10))).toEqual(['1', '2', '3'])
  })
})
