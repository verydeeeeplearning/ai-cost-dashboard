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
/** 행 이름, 금액과 막대 사이의 간격이다. */
const TEXT_GAP = 12
/** 이 폭보다 좁으면 행 이름과 금액을 막대 위 줄에 두고, 막대 영역을 차트 폭 전체로 넓힌다. */
const COMPACT_WIDTH = 560
const COMPACT_ROW_HEIGHT = 52
/** 좁은 폭에서 행 위쪽 끝부터 행 이름과 금액의 기준선까지, 막대 가운데까지의 거리다. */
const COMPACT_TEXT_OFFSET = 16
const COMPACT_BAR_OFFSET = 34
/** 좁은 폭에서 막대 영역 양쪽의 여백이다. 양쪽 끝의 눈금 문구가 차트 밖으로 나가지 않게 한다. */
const COMPACT_EDGE = 24
/** 눈금 문구 사이의 최소 간격이다. 금액 문구(예를 들어 '-$500K')가 겹치지 않는 폭이다. */
const MIN_TICK_SPACING = 64

export type EffectRowKey = ExperimentKind | 'sum' | 'combined'
export type EffectTone = 'lower' | 'higher' | 'neutral'

/** 문구의 기준점이다. anchor는 SVG text-anchor 값이다. */
export interface TextPosition {
  readonly x: number
  readonly y: number
  readonly anchor: 'start' | 'end'
}

export interface EffectRow {
  readonly key: EffectRowKey
  /** 기준 시나리오 대비 차이다. 음수이면 비용이 줄었다. */
  readonly difference: CostValueDto
  /** 막대 가운데의 세로 좌표다. */
  readonly y: number
  /** 행 이름의 위치다. 넓은 폭에서는 막대 영역 왼쪽, 좁은 폭에서는 막대 위 줄의 왼쪽이다. */
  readonly label: TextPosition
  /** 금액 문구의 위치다. 넓은 폭에서는 막대 영역 오른쪽, 좁은 폭에서는 막대 위 줄의 오른쪽이다. */
  readonly value: TextPosition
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
  /** 절감액 눈금이다. 음수는 비용 증가다. 문구가 겹치지 않도록 0을 포함하는 눈금만 일정한 간격으로 남긴다. */
  readonly ticks: readonly {
    readonly value: number
    readonly position: number
    readonly label: string
  }[]
  readonly rows: readonly EffectRow[]
}

/**
 * 실험별 절감액 차트 모델이다. 계산한 실험마다 한 행을 두고, 두 개 이상이면 실험별 절감액의 합계(참고)와 결합 결과를
 * 더한다. 두 행의 차이가 실험 간 중복 효과다. 절감액은 0에서 오른쪽, 비용 증가는 왼쪽으로 그린다. 좁은 폭에서는 행
 * 이름과 금액을 막대 위 줄에 두어 막대 영역을 넓힌다.
 */
export function experimentEffectChartModel(
  view: ExperimentsViewDto,
  width: number,
): EffectChartModel {
  const entries = entriesOf(view)
  const compact = width < COMPACT_WIDTH
  const rowHeight = compact ? COMPACT_ROW_HEIGHT : ROW_HEIGHT
  const plot = {
    left: compact ? COMPACT_EDGE : LABEL_WIDTH,
    right: width - (compact ? COMPACT_EDGE : VALUE_WIDTH),
    top: TOP,
    bottom: TOP + entries.length * rowHeight,
  }
  const savings = entries.flatMap(({ difference }) =>
    difference.status === 'calculated' ? [-Number(difference.value.amount)] : [],
  )
  const { low, high, step, flat } = domainOf(savings)
  const x = (value: number) => plot.left + ((value - low) / (high - low)) * (plot.right - plot.left)
  const zero = x(0)
  const currency = currencyOf(view)
  return {
    width,
    height: plot.bottom + AXIS_HEIGHT,
    plot,
    zero,
    // 절감액이 모두 0이면 척도가 임의이므로 0 눈금만 둔다.
    ticks: flat
      ? [{ value: 0, position: zero, label: formatMoney({ amount: '0', currency }) }]
      : thinned(
          Array.from({ length: Math.round((high - low) / step) + 1 }, (_, index) => {
            const value = low + step * index
            return {
              value,
              position: x(value),
              label: formatMoney({ amount: String(value), currency }),
            }
          }),
          Math.round(-low / step),
        ),
    rows: entries.map(({ key, difference }, index) => {
      const top = plot.top + rowHeight * index
      const y = compact ? top + COMPACT_BAR_OFFSET : top + ROW_HEIGHT / 2
      const text = compact
        ? {
            label: { x: plot.left, y: top + COMPACT_TEXT_OFFSET, anchor: 'start' as const },
            value: { x: plot.right, y: top + COMPACT_TEXT_OFFSET, anchor: 'end' as const },
          }
        : {
            label: { x: plot.left - TEXT_GAP, y: y + 4, anchor: 'end' as const },
            value: { x: plot.right + TEXT_GAP, y: y + 4, anchor: 'start' as const },
          }
      const reference = key === 'sum'
      if (difference.status !== 'calculated') {
        return { key, difference, y, ...text, tone: 'neutral', reference }
      }
      const end = x(-Number(difference.value.amount))
      return {
        key,
        difference,
        y,
        ...text,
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

/**
 * 눈금 문구가 겹치지 않도록 눈금을 건너뛴다. 눈금 사이가 최소 간격보다 좁으면 0에서 같은 개수만큼 떨어진 눈금만
 * 남기므로, 0은 항상 남는다.
 */
function thinned<T extends { readonly position: number }>(
  ticks: readonly T[],
  zeroIndex: number,
): T[] {
  const [first, second] = ticks
  if (first === undefined || second === undefined) {
    return [...ticks]
  }
  const stride = Math.max(
    1,
    Math.ceil(MIN_TICK_SPACING / Math.abs(second.position - first.position)),
  )
  return ticks.filter((_, index) => (index - zeroIndex) % stride === 0)
}

/**
 * 절감액을 덮는 눈금 척도다. 0을 포함하고, 양쪽 끝은 같은 눈금 간격의 배수다. 모든 절감액이 0이면 0부터 시작하는 임의
 * 척도를 사용하고 flat으로 알린다.
 */
function domainOf(savings: readonly number[]): {
  readonly low: number
  readonly high: number
  readonly step: number
  readonly flat: boolean
} {
  const high = Math.max(0, ...savings)
  const low = Math.min(0, ...savings)
  const { step } = niceScale(Math.max(high, -low))
  const top = Math.ceil(high / step - 1e-9) * step
  const bottom = -Math.ceil(-low / step - 1e-9) * step
  return top === bottom
    ? { low: 0, high: step * 4, step, flat: true }
    : { low: bottom, high: top, step, flat: false }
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
