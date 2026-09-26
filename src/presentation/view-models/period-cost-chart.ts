import type { CostValueDto, MoneyDto, PeriodDto } from '@/application/dtos/common'
import type { MixViewDto } from '@/application/dtos/mix-view'
import { formatMoney } from './format'

// 기간별 비용 막대 차트의 좌표를 계산한다. 금액은 유스케이스가 계산한 값을 그대로 쓰고, 화면에서 다시 합산하지 않는다.

const HEIGHT = 300
const MARGIN = { top: 52, right: 16, bottom: 30, left: 64 } as const
const MAX_BAR_WIDTH = 128
const BAR_RATIO = 0.5
const TICK_COUNT = 4

export interface PeriodBudget {
  readonly periodId: string
  readonly budget: MoneyDto
}

export interface ChartSegment {
  readonly optionId: string
  readonly money: MoneyDto
  readonly y: number
  readonly height: number
}

export interface ChartBar {
  readonly periodId: string
  readonly label: string
  readonly x: number
  readonly width: number
  readonly center: number
  readonly total: CostValueDto
  readonly baseline: CostValueDto
  /** 산정한 대안의 금액을 아래에서부터 쌓은 조각이다. */
  readonly segments: readonly ChartSegment[]
  /** 미산정이거나 적용 불가인 대안이다. 막대에 그리지 않는다. */
  readonly missingOptionIds: readonly string[]
  /** 막대 위 이름표를 놓을 위쪽 좌표다. 막대와 예산 표시 중 더 높은 위치다. */
  readonly labelTop: number
  readonly budget?: { readonly money: MoneyDto; readonly y: number }
}

export interface PeriodChartModel {
  readonly width: number
  readonly height: number
  readonly plot: {
    readonly left: number
    readonly right: number
    readonly top: number
    readonly bottom: number
  }
  readonly yTicks: readonly {
    readonly value: number
    readonly position: number
    readonly label: string
  }[]
  readonly bars: readonly ChartBar[]
  /** 범례와 표의 대안 순서다. 기준정보의 대안 순서를 따른다. */
  readonly optionIds: readonly string[]
}

/** 선택 조합의 기간별 대안 금액을 쌓은 막대 차트 모델이다. 세로축은 0에서 시작하는 선형 척도다. */
export function periodCostChartModel(
  view: MixViewDto,
  periods: readonly PeriodDto[],
  budgets: readonly PeriodBudget[],
  width: number,
): PeriodChartModel {
  const plot = {
    left: MARGIN.left,
    right: width - MARGIN.right,
    top: MARGIN.top,
    bottom: HEIGHT - MARGIN.bottom,
  }
  const optionIds = view.selected.options.map(({ optionId }) => optionId)
  const stacks = view.selected.periods.map((period) => ({
    period,
    calculated: period.options.flatMap((option) =>
      option.cost.status === 'calculated'
        ? [{ optionId: option.optionId, money: option.cost.value }]
        : [],
    ),
    missing: period.options
      .filter((option) => option.cost.status !== 'calculated')
      .map(({ optionId }) => optionId),
  }))
  const peaks = [
    ...stacks.map(({ calculated }) => sum(calculated.map(({ money }) => money))),
    ...budgets.map(({ budget }) => Number(budget.amount)),
  ]
  const { step, max } = niceScale(Math.max(0, ...peaks))
  const y = (value: number) => plot.bottom - (value / max) * (plot.bottom - plot.top)
  const currency = firstCurrency(view, budgets)
  const slot = (plot.right - plot.left) / Math.max(stacks.length, 1)
  const barWidth = Math.min(MAX_BAR_WIDTH, slot * BAR_RATIO)
  const bars = stacks.map(({ period, calculated, missing }, index) => {
    const x = plot.left + slot * index + (slot - barWidth) / 2
    let running = 0
    const segments = calculated.map(({ optionId, money }) => {
      const amount = Number(money.amount)
      const segment: ChartSegment = {
        optionId,
        money,
        y: y(running + amount),
        height: y(running) - y(running + amount),
      }
      running += amount
      return segment
    })
    const budget = budgets.find((item) => item.periodId === period.periodId)?.budget
    const budgetY = budget === undefined ? undefined : y(Number(budget.amount))
    const bar: ChartBar = {
      periodId: period.periodId,
      label: periods.find((item) => item.periodId === period.periodId)?.label ?? period.periodId,
      x,
      width: barWidth,
      center: x + barWidth / 2,
      total: period.total,
      baseline:
        view.baseline.periods.find((item) => item.periodId === period.periodId)?.total ??
        period.total,
      segments,
      missingOptionIds: missing,
      labelTop: Math.min(y(running), budgetY ?? plot.bottom),
      ...(budget === undefined || budgetY === undefined
        ? {}
        : { budget: { money: budget, y: budgetY } }),
    }
    return bar
  })
  const yTicks = Array.from({ length: Math.round(max / step) + 1 }, (_, index) => {
    const value = step * index
    return {
      value,
      position: y(value),
      label: formatMoney({ amount: String(value), currency }),
    }
  })
  return { width, height: HEIGHT, plot, yTicks, bars, optionIds }
}

function sum(amounts: readonly MoneyDto[]): number {
  return amounts.reduce((total, money) => total + Number(money.amount), 0)
}

/** 최댓값을 덮는 눈금 간격과 축 최댓값이다. 간격은 1, 2, 2.5, 5의 10의 거듭제곱 배다. */
export function niceScale(peak: number): { readonly step: number; readonly max: number } {
  if (!(peak > 0)) {
    return { step: 1, max: TICK_COUNT }
  }
  const raw = peak / TICK_COUNT
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const normalized = raw / magnitude
  const nice =
    normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10
  const step = nice * magnitude
  return { step, max: Math.ceil(peak / step - 1e-9) * step }
}

function firstCurrency(view: MixViewDto, budgets: readonly PeriodBudget[]): string {
  for (const period of view.selected.periods) {
    for (const option of period.options) {
      if (option.cost.status === 'calculated') {
        return option.cost.value.currency
      }
    }
  }
  return budgets[0]?.budget.currency ?? 'USD'
}
