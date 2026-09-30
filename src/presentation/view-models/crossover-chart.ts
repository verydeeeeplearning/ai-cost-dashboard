import type { CostValueDto } from '@/application/dtos/common'
import type { CrossoverViewDto } from '@/application/dtos/crossover-view'
import { COPY } from '@/presentation/copy'
import { compactNumber, formatMoney } from './format'

// 전환 지점 차트의 척도와 도형 위치를 계산한다. 금액과 사용량은 유스케이스가 계산한 값을 그대로 쓰고,
// 화면 위치를 정할 때만 부동소수점으로 바꾼다. 위치 계산 결과를 금액 계산에 다시 쓰지 않는다.

export interface ChartInput extends Pick<
  CrossoverViewDto,
  'range' | 'monthlyTokens' | 'series' | 'crossovers' | 'usagePresets'
> {
  readonly costsAtUsage: readonly { readonly optionId: string; readonly cost: CostValueDto }[]
}

export interface ChartTick {
  readonly value: number
  readonly position: number
  readonly label: string
}

export interface ChartModel {
  readonly width: number
  readonly height: number
  readonly plot: {
    readonly left: number
    readonly right: number
    readonly top: number
    readonly bottom: number
  }
  readonly xTicks: readonly ChartTick[]
  readonly yTicks: readonly ChartTick[]
  /** 미산정 점에서 선을 끊는다. 산정한 점이 없으면 path는 빈 문자열이다. */
  readonly series: readonly {
    readonly optionId: string
    readonly kind: 'api' | 'gpu'
    readonly path: string
  }[]
  readonly usage: {
    readonly x: number
    readonly monthlyTokens: string
    /** 선택 사용량 표시 글자의 정렬이다. 오른쪽 끝에 가까우면 선의 왼쪽에 둔다. */
    readonly labelAnchor: 'start' | 'end'
    /** 선택 사용량에서 월 비용을 산정한 대안의 점이다. */
    readonly points: readonly { readonly optionId: string; readonly y: number }[]
  }
  readonly crossovers: readonly {
    readonly apiOptionId: string
    readonly monthlyTokens: string
    readonly x: number
    readonly y: number
    /** 전환 사용량 표시 글자다. 예를 들어 '전환 31.6B'다. */
    readonly label: string
    /** 표시 글자의 기준 위치와 정렬이다. 글자는 labelX에서 labelAnchor 방향으로 쓰고, labelY는 글자의 기준선이다. */
    readonly labelX: number
    readonly labelY: number
    readonly labelAnchor: 'start' | 'end'
  }[]
  /** 사용량 범위 안에 있는 연차 사용량이다. */
  readonly presets: readonly {
    readonly periodId: string
    readonly label: string
    readonly x: number
  }[]
  /** 곡선 끝의 이름표 위치다. 넓은 화면에서만 만들고, 이름표끼리 겹치지 않게 차트 위아래 안에 둔다. */
  readonly labels: readonly { readonly optionId: string; readonly y: number }[]
}

export interface SliderRange {
  readonly minMonthlyTokens: string
  readonly maxMonthlyTokens: string
}

export const SLIDER_STEPS = 1000
const SERIES_COLORS = 5
const WIDE_WIDTH = 560
/** 넓은 화면의 오른쪽 여백이다. 곡선 끝 이름표(대안 이름 약 24자)가 들어가는 너비다. */
const LABEL_MARGIN = 184
/** 선택 사용량 표시 글자('선택 143B')가 들어가는 너비다. */
const USAGE_LABEL_WIDTH = 72
/** 전환 사용량 표시 글자('전환 31.6B')의 너비와 높이, 점과 글자 사이의 간격이다. */
const CROSSOVER_LABEL_WIDTH = 64
const CROSSOVER_LABEL_HEIGHT = 12
const CROSSOVER_LABEL_OFFSET = 9
/**
 * 전환 사용량 표시 글자를 둘 위치의 우선순위다. 로그 척도에서 API 비용 선의 기울기는 GPU 비용 선의 기울기보다
 * 같거나 크므로, 전환 지점의 왼쪽 위와 오른쪽 아래에는 두 선이 지나가지 않는다. 따라서 두 위치를 먼저 사용하고,
 * 두 위치가 차트 밖으로 나가면 오른쪽 위, 왼쪽 아래 순서로 사용한다.
 */
const CROSSOVER_LABEL_PLACEMENTS = [
  { anchor: 'end', side: -1, below: false },
  { anchor: 'start', side: 1, below: true },
  { anchor: 'start', side: 1, below: false },
  { anchor: 'end', side: -1, below: true },
] as const
/** 곡선 끝 이름표 사이의 최소 간격이다. 이름표 글자 크기(12px)보다 크다. */
const LABEL_GAP = 20
/** 차트 높이는 너비에 비례하되, 이 범위 안에서 정한다. */
const HEIGHT_RATIO = 0.55
const MIN_HEIGHT = 260
const MAX_HEIGHT = 460
const TICK_MULTIPLIERS = [1, 3] as const
const EPSILON = 1e-9
const DEFAULT_MONEY_DOMAIN = [1, 10] as const

/** 로그 척도다. 정의역 [a, b]의 값을 치역 [c, d]의 위치로 바꾼다. */
export function logScale(
  domain: readonly [number, number],
  range: readonly [number, number],
): (value: number) => number {
  const low = Math.log10(domain[0])
  const high = Math.log10(domain[1])
  const [start, end] = range
  return (value) => start + ((Math.log10(value) - low) / (high - low)) * (end - start)
}

/** 1, 3, 10, 30 간격의 로그 눈금 중 범위 안에 있는 값이다. */
export function logTicks(min: number, max: number): number[] {
  const ticks: number[] = []
  for (
    let exponent = Math.floor(Math.log10(min));
    exponent <= Math.ceil(Math.log10(max));
    exponent += 1
  ) {
    for (const multiplier of TICK_MULTIPLIERS) {
      const value = multiplier * 10 ** exponent
      if (value >= min * (1 - EPSILON) && value <= max * (1 + EPSILON)) {
        ticks.push(value)
      }
    }
  }
  return ticks
}

/** 값의 범위를 감싸는 10의 거듭제곱 눈금이다. 눈금은 2개 이상이다. */
export function powerTicks(min: number, max: number): number[] {
  const low = Math.floor(Math.log10(min) + EPSILON)
  const high = Math.max(Math.ceil(Math.log10(max) - EPSILON), low + 1)
  return Array.from({ length: high - low + 1 }, (_, index) => 10 ** (low + index))
}

/** 월 사용량을 0~1000 막대 위치로 바꾼다. 범위를 벗어난 사용량은 양 끝 위치다. */
export function usageToSlider(monthlyTokens: string, range: SliderRange): number {
  const position = logScale(bounds(range), [0, SLIDER_STEPS])(Number(monthlyTokens))
  return Math.min(Math.max(Math.round(position), 0), SLIDER_STEPS)
}

/** 막대 위치를 정수 월 사용량으로 바꾼다. 양 끝 위치는 사용량 범위의 양 끝 값이다. */
export function sliderToUsage(position: number, range: SliderRange): string {
  if (position <= 0) {
    return range.minMonthlyTokens
  }
  if (position >= SLIDER_STEPS) {
    return range.maxMonthlyTokens
  }
  const [min, max] = bounds(range)
  const exponent = Math.log10(min) + (position / SLIDER_STEPS) * (Math.log10(max) - Math.log10(min))
  return String(Math.round(10 ** exponent))
}

export function chartModel(input: ChartInput, width: number): ChartModel {
  const wide = width >= WIDE_WIDTH
  const height = Math.round(Math.min(Math.max(width * HEIGHT_RATIO, MIN_HEIGHT), MAX_HEIGHT))
  const plot = { left: 60, right: width - (wide ? LABEL_MARGIN : 16), top: 28, bottom: height - 40 }
  const [minTokens, maxTokens] = bounds(input.range)
  const x = logScale([minTokens, maxTokens], [plot.left, plot.right])
  const clampX = (tokens: number) => Math.min(Math.max(x(tokens), plot.left), plot.right)
  const amounts = moneyAmounts(input)
  const yTickValues = powerTicks(
    amounts.length === 0 ? DEFAULT_MONEY_DOMAIN[0] : Math.min(...amounts),
    amounts.length === 0 ? DEFAULT_MONEY_DOMAIN[1] : Math.max(...amounts),
  )
  const y = logScale(
    [yTickValues[0] ?? DEFAULT_MONEY_DOMAIN[0], yTickValues.at(-1) ?? DEFAULT_MONEY_DOMAIN[1]],
    [plot.bottom, plot.top],
  )
  const currency = currencyOf(input)
  const inRange = (tokens: number) =>
    tokens >= minTokens * (1 - EPSILON) && tokens <= maxTokens * (1 + EPSILON)
  const usageX = clampX(Number(input.monthlyTokens))
  return {
    width,
    height,
    plot,
    xTicks: logTicks(minTokens, maxTokens).map((value) => ({
      value,
      position: x(value),
      label: compactNumber(value),
    })),
    yTicks: yTickValues.map((value) => ({
      value,
      position: y(value),
      label: formatMoney({ amount: String(value), currency }),
    })),
    series: input.series.map((series) => ({
      optionId: series.optionId,
      kind: series.kind,
      path: pathOf(series.points, (tokens) => x(tokens), y),
    })),
    usage: {
      x: usageX,
      monthlyTokens: input.monthlyTokens,
      labelAnchor: usageX > plot.right - USAGE_LABEL_WIDTH ? 'end' : 'start',
      points: input.costsAtUsage.flatMap(({ optionId, cost }) => {
        const amount = amountOf(cost)
        return amount === undefined ? [] : [{ optionId, y: y(amount) }]
      }),
    },
    crossovers: input.crossovers.flatMap(({ apiOptionId, result }) => {
      if (result.status !== 'found' || !inRange(Number(result.monthlyTokens))) {
        return []
      }
      const point = { x: x(Number(result.monthlyTokens)), y: y(Number(result.selfHostCost.amount)) }
      return [
        {
          apiOptionId,
          monthlyTokens: result.monthlyTokens,
          ...point,
          label: COPY.chart.crossoverMarker(compactNumber(result.monthlyTokens)),
          ...crossoverLabelPosition(point, plot),
        },
      ]
    }),
    presets: input.usagePresets.flatMap(({ periodId, label, monthlyTokens }) => {
      const tokens = Number(monthlyTokens)
      return tokens > 0 && inRange(tokens) ? [{ periodId, label, x: x(tokens) }] : []
    }),
    labels: wide ? endLabels(input, y, plot) : [],
  }
}

/** 전환 사용량 표시 글자의 위치다. 우선순위에 따라 차트 안에 들어가는 첫 위치를 사용한다. */
function crossoverLabelPosition(
  point: { readonly x: number; readonly y: number },
  plot: ChartModel['plot'],
): { labelX: number; labelY: number; labelAnchor: 'start' | 'end' } {
  const positionOf = ({ anchor, side, below }: (typeof CROSSOVER_LABEL_PLACEMENTS)[number]) => ({
    labelX: point.x + side * CROSSOVER_LABEL_OFFSET,
    labelY: below
      ? point.y + CROSSOVER_LABEL_OFFSET + CROSSOVER_LABEL_HEIGHT
      : point.y - CROSSOVER_LABEL_OFFSET,
    labelAnchor: anchor,
  })
  const fits = ({ labelX, labelY, labelAnchor }: ReturnType<typeof positionOf>) => {
    const left = labelAnchor === 'end' ? labelX - CROSSOVER_LABEL_WIDTH : labelX
    return (
      left >= plot.left &&
      left + CROSSOVER_LABEL_WIDTH <= plot.right &&
      labelY - CROSSOVER_LABEL_HEIGHT >= plot.top &&
      labelY <= plot.bottom
    )
  }
  return (
    CROSSOVER_LABEL_PLACEMENTS.map(positionOf).find(fits) ??
    positionOf(CROSSOVER_LABEL_PLACEMENTS[0])
  )
}

function bounds(range: SliderRange): [number, number] {
  return [Number(range.minMonthlyTokens), Number(range.maxMonthlyTokens)]
}

/** 산정한 양수 금액이다. 로그 척도에 0과 음수를 그릴 수 없으므로 제외한다. */
function amountOf(cost: CostValueDto): number | undefined {
  if (cost.status !== 'calculated') {
    return undefined
  }
  const amount = Number(cost.value.amount)
  return amount > 0 ? amount : undefined
}

function moneyAmounts(input: ChartInput): number[] {
  const costs = [
    ...input.series.flatMap(({ points }) => points.map(({ cost }) => cost)),
    ...input.costsAtUsage.map(({ cost }) => cost),
  ]
  const crossoverAmounts = input.crossovers.flatMap(({ result }) =>
    result.status === 'found' ? [Number(result.selfHostCost.amount)] : [],
  )
  return [
    ...costs.flatMap((cost) => {
      const amount = amountOf(cost)
      return amount === undefined ? [] : [amount]
    }),
    ...crossoverAmounts.filter((amount) => amount > 0),
  ]
}

function currencyOf(input: ChartInput): string {
  for (const { points } of input.series) {
    for (const { cost } of points) {
      if (cost.status === 'calculated') {
        return cost.value.currency
      }
    }
  }
  return 'USD'
}

function pathOf(
  points: ChartInput['series'][number]['points'],
  x: (tokens: number) => number,
  y: (amount: number) => number,
): string {
  const commands: string[] = []
  let drawing = false
  for (const point of points) {
    const amount = amountOf(point.cost)
    if (amount === undefined) {
      drawing = false
      continue
    }
    const command = drawing ? 'L' : 'M'
    commands.push(`${command}${x(Number(point.monthlyTokens)).toFixed(1)} ${y(amount).toFixed(1)}`)
    drawing = true
  }
  return commands.join(' ')
}

/**
 * 곡선의 마지막 산정 점 옆에 이름표를 둔다. 먼저 이름표가 겹치지 않도록 아래로 벌리고, 다음으로 차트 아래쪽을
 * 넘은 이름표를 간격을 유지한 채 위로 옮긴다.
 */
function endLabels(
  input: ChartInput,
  y: (amount: number) => number,
  plot: ChartModel['plot'],
): ChartModel['labels'] {
  const labels = input.series
    .flatMap(({ optionId, points }) => {
      const last = points.findLast((point) => amountOf(point.cost) !== undefined)
      const amount = last === undefined ? undefined : amountOf(last.cost)
      return amount === undefined ? [] : [{ optionId, y: y(amount) }]
    })
    .toSorted((left, right) => left.y - right.y)
  const spread: { optionId: string; y: number }[] = []
  for (const label of labels) {
    const previous = spread.at(-1)
    spread.push(
      previous !== undefined && label.y - previous.y < LABEL_GAP
        ? { ...label, y: previous.y + LABEL_GAP }
        : label,
    )
  }
  const placed: { optionId: string; y: number }[] = []
  for (const label of spread.toReversed()) {
    const below = placed.at(-1)
    const limit = below === undefined ? plot.bottom : below.y - LABEL_GAP
    placed.push({ ...label, y: Math.min(label.y, limit) })
  }
  return placed.toReversed()
}

/** 곡선 순서대로 계열 색을 정한다. 차트, 범례, 순위 목록이 같은 색을 쓴다. */
export function seriesColor(
  series: readonly { readonly optionId: string }[],
  optionId: string,
): string {
  const index = Math.max(
    series.findIndex((item) => item.optionId === optionId),
    0,
  )
  return `var(--series-${(index % SERIES_COLORS) + 1})`
}
