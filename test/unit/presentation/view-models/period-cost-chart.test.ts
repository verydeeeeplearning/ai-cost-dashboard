import { describe, expect, it } from 'vitest'
import type { MixViewDto } from '@/application/dtos/mix-view'
import { niceScale, periodCostChartModel } from '@/presentation/view-models/period-cost-chart'
import { mixFixture } from '../../../support/presentation'

/** 모든 대안 금액을 미산정으로 바꾼 화면 DTO다. */
function allUnknown(view: MixViewDto): MixViewDto {
  return {
    ...view,
    selected: {
      ...view.selected,
      periods: view.selected.periods.map((period) => ({
        ...period,
        options: period.options.map((option) => ({
          ...option,
          cost: { status: 'unknown', reasonCode: 'MISSING_PRICE', missingFields: [] },
        })),
      })),
    },
  }
}

describe('niceScale', () => {
  it.each([
    [0, 1, 4],
    [-5, 1, 4],
    [4, 1, 4],
    [7, 2, 8],
    [9, 2.5, 10],
    [18, 5, 20],
    [36, 10, 40],
    [14_800, 5_000, 15_000],
  ])('최댓값 %d를 덮는 눈금 간격 %d와 축 최댓값 %d를 정한다', (peak, step, max) => {
    // Act
    const scale = niceScale(peak)

    // Assert
    expect(scale).toEqual({ step, max })
  })
})

describe('periodCostChartModel', () => {
  it('기간 이름을 모르면 기간 ID를 이름으로 쓰고, 기준안 금액이 없으면 선택 조합 합계를 쓴다', async () => {
    // Arrange
    const { view } = await mixFixture()
    const withoutBaseline: MixViewDto = {
      ...view,
      baseline: { ...view.baseline, periods: [] },
    }

    // Act
    const model = periodCostChartModel(withoutBaseline, [], [], 640)

    // Assert
    expect(model.bars.map((bar) => bar.label)).toEqual(['Y1', 'Y2'])
    expect(model.bars.map((bar) => bar.baseline)).toEqual(model.bars.map((bar) => bar.total))
  })

  it('산정한 금액이 없으면 예산 통화로 축 눈금을 표시한다', async () => {
    // Arrange
    const { view } = await mixFixture()

    // Act
    const model = periodCostChartModel(
      allUnknown(view),
      [],
      [{ periodId: 'Y1', budget: { amount: '10000', currency: 'EUR' } }],
      640,
    )

    // Assert
    expect(model.bars.every((bar) => bar.segments.length === 0)).toBe(true)
    expect(model.yTicks.at(-1)?.label).toContain('€')
  })

  it('산정한 금액과 예산이 모두 없으면 USD로 축 눈금을 표시한다', async () => {
    // Arrange
    const { view } = await mixFixture()

    // Act
    const model = periodCostChartModel(allUnknown(view), [], [], 640)

    // Assert
    expect(model.yTicks.map((tick) => tick.value)).toEqual([0, 1, 2, 3, 4])
    expect(model.yTicks.at(-1)?.label).toContain('$')
  })
})
