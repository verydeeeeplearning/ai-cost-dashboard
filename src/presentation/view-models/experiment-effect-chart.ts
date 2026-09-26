import type { CostValueDto } from '@/application/dtos/common'
import type { ExperimentsViewDto } from '@/application/dtos/experiments-view'
import type { ExperimentKind } from '@/application/dtos/scenario-input'
import { formatMoney } from './format'
import { niceScale } from './period-cost-chart'

// 실험별 절감액 막대 차트의 좌표를 계산한다. 절감액은 기준 시나리오 대비 차이의 부호를 바꾼 값이며, 유스케이스가 계산한
// 차이를 그대로 사용하고 화면에서 다시 합산하지 않는다.

const LABEL_WIDTH = 168
const VALUE_WIDTH = 120
const TOP = 8
const ROW_HEIGHT = 40
const AXIS_HEIGHT = 28

export type EffectRowKey = ExperimentKind | 'sum' | 'combined'
export type EffectTone = 'lower' | 'higher' | 'neutral'

export interface EffectRow {
  readonly key: EffectRowKey
  /** 기준 시나리오 대비 차이다. 음수이면 비용이 줄었다. */
  readonly difference: CostValueDto
  /** 행 가운데의 세로 좌표다. */
  readonly y: number
  /** 막대의 시작 좌표와 너비다. 금액을 산정하지 못했으면 막대가 없다. */
  readonly bar?: { readonly x: number; readonly width: number }
  readonly tone: EffectTone
  /** 참고용 행이다. 실험별 절감액의 합계는 실제로 계산한 시나리오가 아니다. */
  readonly reference: boolean
}

export interface EffectChartModel {
  readonly width: number
  readonly height: number
  readonly plot: {
    readonly left: number
    readonly right: number
    readonly top: number
    readonly bottom: number
  }
  /** 절감액 0의 가로 좌표다. */
  readonly zero: number
  /** 절감액 눈금이다. 음수는 비용 증가다. */
  readonly ticks: readonly {
    readonly value: number
    readonly position: number
    readonly label: string
  }[]
  readonly rows: readonly EffectRow[]
}

/**
 * 실험별 절감액 차트 모델이다. 계산한 실험마다 한 행을 두고, 두 개 이상이면 실험별 절감액의 합계(참고)와 결합 결과를
 * 더한다. 두 행의 차이가 실험 간 중복 효과다. 절감액은 0에서 오른쪽, 비용 증가는 왼쪽으로 그린다.
 */
export function experimentEffectChartModel(
  view: ExperimentsViewDto,
  width: number,
): EffectChartModel {
  const entries = entriesOf(view)
  const plot = {
    left: LABEL_WIDTH,
    right: width - VALUE_WIDTH,
    top: TOP,
    bottom: TOP + entries.length * ROW_HEIGHT,
  }
  const savings = entries.flatMap(({ difference }) =>
    difference.status === 'calculated' ? [-Number(difference.value.amount)] : [],
  )
  const { low, high, step } = domainOf(savings)
  const x = (value: number) => plot.left + ((value - low) / (high - low)) * (plot.right - plot.left)
  const zero = x(0)
  const currency = currencyOf(view)
  return {
    width,
    height: plot.bottom + AXIS_HEIGHT,
    plot,
    zero,
    ticks: Array.from({ length: Math.round((high - low) / step) + 1 }, (_, index) => {
      const value = low + step * index
      return {
        value,
        position: x(value),
        label: formatMoney({ amount: String(value), currency }),
      }
    }),
    rows: entries.map(({ key, difference }, index) => {
      const y = plot.top + ROW_HEIGHT * index + ROW_HEIGHT / 2
      const reference = key === 'sum'
      if (difference.status !== 'calculated') {
        return { key, difference, y, tone: 'neutral', reference }
      }
      const end = x(-Number(difference.value.amount))
      return {
        key,
        difference,
        y,
        bar: { x: Math.min(zero, end), width: Math.abs(end - zero) },
        tone: toneOf(Number(difference.value.amount)),
        reference,
      }
    }),
  }
}

function entriesOf(
  view: ExperimentsViewDto,
): { readonly key: EffectRowKey; readonly difference: CostValueDto }[] {
  const experiments = view.experiments.flatMap(({ kind, outcome }) =>
    outcome === undefined ? [] : [{ key: kind, difference: outcome.difference }],
  )
  const { combined } = view
  if (experiments.length < 2 || combined === undefined) {
    return experiments
  }
  return [
    ...experiments,
    { key: 'sum', difference: combined.sumOfIndividual },
    { key: 'combined', difference: combined.difference },
  ]
}

/** 절감액을 덮는 눈금 척도다. 0을 포함하고, 양쪽 끝은 같은 눈금 간격의 배수다. */
function domainOf(savings: readonly number[]): {
  readonly low: number
  readonly high: number
  readonly step: number
} {
  const high = Math.max(0, ...savings)
  const low = Math.min(0, ...savings)
  const { step } = niceScale(Math.max(high, -low))
  const top = Math.ceil(high / step - 1e-9) * step
  const bottom = -Math.ceil(-low / step - 1e-9) * step
  return top === bottom ? { low: 0, high: step * 4, step } : { low: bottom, high: top, step }
}

function toneOf(difference: number): EffectTone {
  if (difference === 0) {
    return 'neutral'
  }
  return difference < 0 ? 'lower' : 'higher'
}

function currencyOf(view: ExperimentsViewDto): string {
  const { cumulative } = view.base
  if (cumulative.status === 'calculated') {
    return cumulative.value.currency
  }
  return cumulative.status === 'unknown' ? (cumulative.knownPartial?.currency ?? 'USD') : 'USD'
}
