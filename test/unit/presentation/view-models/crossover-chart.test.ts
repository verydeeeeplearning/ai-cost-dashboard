import { describe, expect, it } from 'vitest'
import type { CostValueDto } from '@/application/dtos/common'
import {
  chartModel,
  logScale,
  logTicks,
  powerTicks,
  sliderToUsage,
  usageToSlider,
  type ChartInput,
} from '@/presentation/view-models/crossover-chart'

const usd = (amount: string): CostValueDto => ({
  status: 'calculated',
  value: { amount, currency: 'USD' },
})
const unknown: CostValueDto = {
  status: 'unknown',
  reasonCode: 'MISSING_PRICE',
  missingFields: ['pricePerGpu'],
}

const range = { minMonthlyTokens: '1000000000', maxMonthlyTokens: '300000000000' }

function input(overrides: Partial<ChartInput> = {}): ChartInput {
  const tokens = ['1000000000', '10000000000', '100000000000']
  return {
    range: { minMonthlyTokens: '1000000000', maxMonthlyTokens: '100000000000' },
    monthlyTokens: '10000000000',
    series: [
      {
        optionId: 'api',
        kind: 'api',
        points: tokens.map((monthlyTokens, index) => ({
          monthlyTokens,
          cost: usd(['100', '1000', '10000'][index] ?? '0'),
        })),
      },
      {
        optionId: 'gpu',
        kind: 'gpu',
        points: tokens.map((monthlyTokens, index) => ({
          monthlyTokens,
          cost: index === 1 ? unknown : usd(['1000', '0', '5000'][index] ?? '0'),
        })),
      },
    ],
    costsAtUsage: [
      { optionId: 'api', cost: usd('1000') },
      { optionId: 'gpu', cost: unknown },
    ],
    crossovers: [
      {
        apiOptionId: 'api',
        result: {
          status: 'found',
          monthlyTokens: '31622776602',
          selfHostCost: { amount: '3162', currency: 'USD' },
          apiCost: { amount: '3162.3', currency: 'USD' },
        },
      },
    ],
    usagePresets: [
      { periodId: 'Y1', label: '1년차', monthlyTokens: '10000000000' },
      { periodId: 'Y2', label: '2년차', monthlyTokens: '0' },
    ],
    ...overrides,
  }
}

describe('logScale', () => {
  it('로그 척도로 값을 화면 위치로 바꾼다', () => {
    const scale = logScale([1e9, 1e11], [0, 100])
    expect(scale(1e9)).toBe(0)
    expect(scale(1e10)).toBe(50)
    expect(scale(1e11)).toBe(100)
  })
})

describe('눈금', () => {
  it('사용량 축은 1, 3, 10 간격의 눈금을 범위 안에서만 만든다', () => {
    expect(logTicks(1e9, 3e11)).toEqual([1e9, 3e9, 1e10, 3e10, 1e11, 3e11])
    expect(logTicks(2e6, 5e7)).toEqual([3e6, 1e7, 3e7])
  })

  it('금액 축은 값의 범위를 감싸는 10의 거듭제곱 눈금을 만든다', () => {
    expect(powerTicks(0.72, 28800)).toEqual([0.1, 1, 10, 100, 1000, 10000, 100000])
    expect(powerTicks(1000, 1000)).toEqual([1000, 10000])
  })
})

describe('사용량 막대 위치', () => {
  it('사용량 범위를 0~1000 위치의 로그 척도로 바꾼다', () => {
    expect(usageToSlider('1000000000', range)).toBe(0)
    expect(usageToSlider('300000000000', range)).toBe(1000)
    expect(sliderToUsage(0, range)).toBe('1000000000')
    expect(sliderToUsage(1000, range)).toBe('300000000000')
    expect(sliderToUsage(500, range)).toBe('17320508076')
  })

  it('범위를 벗어난 사용량은 양 끝 위치로 표시한다', () => {
    expect(usageToSlider('10', range)).toBe(0)
    expect(usageToSlider('900000000000', range)).toBe(1000)
  })
})

describe('chartModel', () => {
  it('눈금 이름을 짧게 표기하고 금액 축은 산정한 금액을 모두 포함한다', () => {
    // Act
    const model = chartModel(input(), 720)

    // Assert
    expect(model.xTicks.map(({ label }) => label)).toEqual(['1B', '3B', '10B', '30B', '100B'])
    expect(model.yTicks.map(({ label }) => label)).toEqual(['$100', '$1K', '$10K'])
  })

  it('미산정 점은 선을 끊어 0원처럼 그리지 않는다', () => {
    // Act
    const model = chartModel(input(), 720)

    // Assert
    const gpu = model.series.find(({ optionId }) => optionId === 'gpu')
    expect(gpu?.path.match(/M/g)).toHaveLength(2)
    expect(gpu?.path).not.toContain('L')
    const api = model.series.find(({ optionId }) => optionId === 'api')
    expect(api?.path.match(/L/g)).toHaveLength(2)
  })

  it('선택 사용량의 위치와 산정한 대안의 점, 전환 지점, 연차 사용량 위치를 계산한다', () => {
    // Act
    const model = chartModel(input(), 720)

    // Assert
    const x = logScale([1e9, 1e11], [model.plot.left, model.plot.right])
    expect(model.usage.x).toBeCloseTo(x(1e10))
    expect(model.usage.points.map(({ optionId }) => optionId)).toEqual(['api'])
    expect(model.crossovers.map(({ apiOptionId }) => apiOptionId)).toEqual(['api'])
    expect(model.crossovers[0]?.x).toBeCloseTo(x(31622776602))
    expect(model.presets.map(({ periodId }) => periodId)).toEqual(['Y1'])
  })

  it('선택 사용량이 오른쪽 끝에 가까우면 표시 글자를 선의 왼쪽에 둔다', () => {
    // Act
    const middle = chartModel(input(), 400)
    const edge = chartModel(input({ monthlyTokens: '100000000000' }), 400)

    // Assert
    expect(middle.usage.labelAnchor).toBe('start')
    expect(edge.usage.labelAnchor).toBe('end')
  })

  it('넓은 화면은 곡선 끝 이름표가 잘리지 않도록 오른쪽 여백을 둔다', () => {
    // Act
    const model = chartModel(input(), 720)

    // Assert
    expect(model.width - model.plot.right).toBeGreaterThanOrEqual(180)
  })

  it('넓은 화면에서만 곡선 끝에 이름표 위치를 만들고 서로 겹치지 않게 벌린다', () => {
    // Act
    const wide = chartModel(input(), 720)
    const narrow = chartModel(input(), 400)

    // Assert
    expect(narrow.labels).toEqual([])
    const [first, second] = wide.labels
    expect(wide.labels.map(({ optionId }) => optionId).toSorted()).toEqual(['api', 'gpu'])
    expect(Math.abs((second?.y ?? 0) - (first?.y ?? 0))).toBeGreaterThanOrEqual(16)
  })

  it('산정한 금액이 없으면 선 없이 기본 금액 축을 사용한다', () => {
    // Act
    const model = chartModel(
      input({
        series: [
          {
            optionId: 'gpu',
            kind: 'gpu',
            points: [{ monthlyTokens: '1000000000', cost: unknown }],
          },
        ],
        costsAtUsage: [],
        crossovers: [],
      }),
      720,
    )

    // Assert
    expect(model.series[0]?.path).toBe('')
    expect(model.yTicks.map(({ value }) => value)).toEqual([1, 10])
  })
})
