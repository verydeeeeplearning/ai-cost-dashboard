import { describe, expect, it } from 'vitest'
import {
  blendedPricePerMillion,
  paretoFrontier,
  qualityPerCost,
  requestCost,
  responseCompletionSeconds,
  type RequestShape,
} from '@/domain/services/model-performance'
import { Decimal } from '@/domain/value-objects/decimal'

const d = Decimal.parse
const shape: RequestShape = { inputTokens: d('1000'), outputTokens: d('500'), multiplier: d('1.2') }
const rates = { inputPerMillion: d('3'), outputPerMillion: d('15') }

describe('blendedPricePerMillion', () => {
  it('업무의 요청당 입력 토큰과 출력 토큰 비율로 입력 단가와 출력 단가를 가중 평균한다', () => {
    // (1000 × 3 + 500 × 15) ÷ 1500 = 7
    expect(blendedPricePerMillion(shape, rates)?.toString()).toBe('7')
  })

  it('요청당 토큰이 0이면 계산하지 않는다', () => {
    expect(
      blendedPricePerMillion({ ...shape, inputTokens: d('0'), outputTokens: d('0') }, rates),
    ).toBeUndefined()
  })

  it('음수 단가나 음수 토큰을 거부한다', () => {
    expect(() => blendedPricePerMillion(shape, { ...rates, inputPerMillion: d('-1') })).toThrow()
    expect(() => blendedPricePerMillion({ ...shape, outputTokens: d('-1') }, rates)).toThrow()
  })
})

describe('requestCost', () => {
  it('요청 1건 비용은 반복 배수를 적용한 입력 비용과 출력 비용의 합이다', () => {
    // 1.2 × (1000 × 3 + 500 × 15) ÷ 1,000,000 = 0.0126
    expect(requestCost(shape, rates).toString()).toBe('0.0126')
  })

  it('반복 배수가 0 이하이면 거부한다', () => {
    expect(() => requestCost({ ...shape, multiplier: d('0') }, rates)).toThrow()
  })
})

describe('qualityPerCost', () => {
  it('지수를 혼합 단가로 나눈다', () => {
    expect(qualityPerCost(d('147'), d('7'))?.toString()).toBe('21')
  })

  it('혼합 단가가 0이거나 미산정이면 계산하지 않는다', () => {
    expect(qualityPerCost(d('147'), d('0'))).toBeUndefined()
    expect(qualityPerCost(d('147'), undefined)).toBeUndefined()
  })
})

describe('responseCompletionSeconds', () => {
  it('첫 토큰 지연에 출력 토큰 생성 시간을 더한다', () => {
    // 0.5 + 500 ÷ 100 = 5.5
    expect(
      responseCompletionSeconds(shape, {
        firstTokenSeconds: d('0.5'),
        outputTokensPerSecond: d('100'),
      })?.toString(),
    ).toBe('5.5')
  })

  it('속도 값이 없거나 0이면 계산하지 않는다', () => {
    expect(responseCompletionSeconds(shape, undefined)).toBeUndefined()
    expect(
      responseCompletionSeconds(shape, {
        firstTokenSeconds: d('0.5'),
        outputTokensPerSecond: d('0'),
      }),
    ).toBeUndefined()
  })
})

describe('paretoFrontier', () => {
  it('단가가 같거나 낮으면서 지수가 같거나 높은 다른 점이 없는 점만 단가 순서로 반환한다', () => {
    // Arrange
    const points = [
      { id: 'expensive-best', price: d('10'), score: d('160') },
      { id: 'cheap-low', price: d('1'), score: d('130') },
      { id: 'dominated', price: d('5'), score: d('135') },
      { id: 'mid', price: d('4'), score: d('150') },
      { id: 'same-price-lower', price: d('4'), score: d('140') },
      { id: 'tie', price: d('4'), score: d('150') },
    ]

    // Act
    const frontier = paretoFrontier(points)

    // Assert
    expect(frontier.map(({ id }) => id)).toEqual(['cheap-low', 'mid', 'tie', 'expensive-best'])
  })

  it('점이 없으면 빈 배열을 반환한다', () => {
    expect(paretoFrontier([])).toEqual([])
  })
})
