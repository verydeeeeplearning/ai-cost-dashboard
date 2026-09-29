import type {
  CurvePointDto,
  HardwareComparisonViewDto,
  HardwareRowDto,
} from '@/application/dtos/hardware-comparison-view'
import { COPY } from '@/presentation/copy'
import { compactNumber, formatMoneyFull, formatSpeed } from './format'

// GPU 하드웨어 비교 그래프의 설정이다. 그래프 라이브러리와 관계없는 형태로 만들고, 컴포넌트가 라이브러리 설정으로
// 바꾼다. 따라서 라이브러리를 바꿔도 이 설정의 시험은 유지된다. 좌표는 화면 표시에만 쓰는 부동소수점이다.

export const HARDWARE_METRICS = Object.freeze([
  'throughput',
  'costPerMillion',
  'tokensPerDollar',
] as const)
export type HardwareMetric = (typeof HARDWARE_METRICS)[number]

export interface PointTooltip {
  readonly hardware: string
  readonly config: string
  readonly precision: string
  readonly interactivity: string
  readonly value: string
  readonly concurrency: string
  readonly measuredAt: string
  readonly runUrl?: string
  readonly source: string
}

export interface ChartPointSpec {
  readonly x: number
  readonly y: number
  readonly tooltip: PointTooltip
}

export interface ChartSeriesSpec {
  readonly hardwareId: string
  readonly name: string
  /** 색 토큰 이름이다. 예를 들어 --series-3이다. */
  readonly color: string
  /** NVIDIA는 실선, AMD는 점선이다. 색을 구분하기 어려워도 선 모양으로 공급사를 구분한다. */
  readonly lineStyle: 'solid' | 'dashed'
  readonly hidden: boolean
  readonly approximated: boolean
  /** 운영점이 측정 범위 밖이면 true다. */
  readonly outOfRange: boolean
  readonly range: { readonly min: number; readonly max: number }
  readonly points: readonly ChartPointSpec[]
}

export interface EnvelopeBandSpec {
  readonly hardwareId: string | null
  readonly color?: string
  readonly from: number
  readonly to: number
  readonly label: string
  /** 그래프의 색 띠에 마우스를 올렸을 때 표시하는 설명이다. */
  readonly description: string
}

export interface HardwareChartSpec {
  readonly metric: HardwareMetric
  readonly xAxis: { readonly label: string }
  readonly yAxis: { readonly label: string; readonly scale: 'linear' | 'log' }
  readonly series: readonly ChartSeriesSpec[]
  /** 비용 지표에서 가격이 없어 그래프에 넣지 않은 하드웨어 이름이다. */
  readonly unpriced: readonly string[]
  /** 곡선 없이 추정 처리량으로 계산한 하드웨어 이름이다. */
  readonly estimateOnly: readonly string[]
  readonly operatingPoint: { readonly x: number; readonly label: string }
  readonly envelope: readonly EnvelopeBandSpec[]
  readonly crossings: readonly { readonly x: number; readonly label: string }[]
  /** 화면 낭독기용 요약이다. */
  readonly summary: string
}

/**
 * 하드웨어의 색 순서다. 모델이나 정밀도를 바꿔도 같은 하드웨어는 같은 색을 사용하도록 하드웨어 ID로 정한다. 목록에
 * 없는 하드웨어는 마지막 색을 사용한다.
 */
const COLOR_ORDER = Object.freeze([
  'h100',
  'h200',
  'b200',
  'b300',
  'gb200',
  'gb300',
  'mi300x',
  'mi325x',
  'mi355x',
  'a100',
])

export function hardwareColorToken(hardwareId: string): string {
  const index = COLOR_ORDER.indexOf(hardwareId)
  return `--series-${(index < 0 ? COLOR_ORDER.length - 1 : index) + 1}`
}

const FRAMEWORK_NAMES: Readonly<Record<string, string>> = Object.freeze({
  sglang: 'SGLang',
  vllm: 'vLLM',
  trt: 'TensorRT-LLM',
  atom: 'ATOM',
  'atom-disagg': 'ATOM',
  'dynamo-sglang': 'Dynamo SGLang',
  'dynamo-vllm': 'Dynamo vLLM',
  'dynamo-trt': 'Dynamo TensorRT-LLM',
  'llmd-vllm': 'llm-d vLLM',
  'mori-sglang': 'MoRI SGLang',
  'mooncake-atom': 'Mooncake ATOM',
  'vllm-disagg': 'vLLM',
})

/** 측정 구성 문구다. 예를 들어 'SGLang · MTP · 분리 구성'이다. 추측 디코딩이 없으면 생략한다. */
export function curveConfigText(curve: {
  readonly framework: string
  readonly specDecoding: string
  readonly disaggregated: boolean
}): string {
  return [
    FRAMEWORK_NAMES[curve.framework] ?? curve.framework,
    curve.specDecoding === 'none' ? '' : curve.specDecoding.toUpperCase(),
    curve.disaggregated ? COPY.hardwarePage.disaggregated : '',
  ]
    .filter((part) => part !== '')
    .join(' · ')
}

const valueOf = (point: CurvePointDto, metric: HardwareMetric): string | undefined =>
  metric === 'throughput' ? point.throughputPerGpu : point[metric]

function valueText(metric: HardwareMetric, value: string, currency: string): string {
  const copy = COPY.hardwarePage.tooltipValue
  if (metric === 'throughput') {
    return copy.throughput(new Intl.NumberFormat('ko-KR').format(Math.round(Number(value))))
  }
  return metric === 'costPerMillion'
    ? copy.costPerMillion(formatMoneyFull({ amount: value, currency }))
    : copy.tokensPerDollar(compactNumber(value))
}

/** 하드웨어 비교 결과를 선택한 지표의 그래프 설정으로 바꾼다. */
export function hardwareChartSpec(
  view: HardwareComparisonViewDto,
  options: { readonly metric: HardwareMetric; readonly hidden: ReadonlySet<string> },
): HardwareChartSpec {
  const { metric, hidden } = options
  const copy = COPY.hardwarePage
  const operatingPoint = Number(view.operatingPoint)
  const nameOf = (hardwareId: string) =>
    view.hardware.find((row) => row.hardwareId === hardwareId)?.name ?? hardwareId
  const measured = view.hardware.filter(
    (row): row is HardwareRowDto & { curve: NonNullable<HardwareRowDto['curve']> } =>
      row.curve !== undefined,
  )
  const priced = (row: (typeof measured)[number]) =>
    row.curve.points.every((point) => valueOf(point, metric) !== undefined)
  const series = measured.filter(priced).map((row): ChartSeriesSpec => {
    const range = { min: Number(row.curve.range.min), max: Number(row.curve.range.max) }
    return {
      hardwareId: row.hardwareId,
      name: row.name,
      color: hardwareColorToken(row.hardwareId),
      lineStyle: row.vendor === 'amd' ? 'dashed' : 'solid',
      hidden: hidden.has(row.hardwareId),
      approximated: row.approximated,
      outOfRange: operatingPoint < range.min || operatingPoint > range.max,
      range,
      points: row.curve.points.map((point) => {
        const value = valueOf(point, metric) as string
        return {
          x: Number(point.interactivity),
          y: Number(value),
          tooltip: {
            hardware: row.name,
            config: curveConfigText(row.curve),
            precision: view.precision.toUpperCase(),
            interactivity: copy.speed(formatSpeed(point.interactivity)),
            value: valueText(metric, value, view.currency),
            concurrency: copy.concurrency(point.concurrency),
            measuredAt: copy.measuredAt(row.curve.date),
            ...(point.runUrl === undefined ? {} : { runUrl: point.runUrl }),
            source: copy.measurementSource(view.source.name, view.source.retrievedAt),
          },
        }
      }),
    }
  })
  const envelope = view.envelope.map(({ hardwareId, from, to }): EnvelopeBandSpec => {
    const name = hardwareId === null ? copy.noMeasurement : nameOf(hardwareId)
    return {
      hardwareId,
      ...(hardwareId === null ? {} : { color: hardwareColorToken(hardwareId) }),
      from: Number(from),
      to: Number(to),
      label: copy.rangeItem(formatSpeed(from), formatSpeed(to), name),
      description: copy.envelopeDescription(formatSpeed(from), formatSpeed(to), name),
    }
  })
  return {
    metric,
    xAxis: { label: copy.axisX },
    yAxis: { label: copy.axisY[metric], scale: metric === 'costPerMillion' ? 'log' : 'linear' },
    series,
    unpriced: measured.filter((row) => !priced(row)).map(({ name }) => name),
    estimateOnly: view.hardware.filter(({ curve }) => curve === undefined).map(({ name }) => name),
    operatingPoint: {
      x: operatingPoint,
      label: copy.operatingPointMark(formatSpeed(view.operatingPoint)),
    },
    envelope,
    crossings: view.crossings.map(({ interactivity, from, to }) => ({
      x: Number(interactivity),
      label: copy.crossing(formatSpeed(interactivity), nameOf(from), nameOf(to)),
    })),
    summary: copy.summary(
      copy.metrics[metric],
      series.length,
      series
        .map(({ name, range }) =>
          copy.rangeOf(name, formatSpeed(String(range.min)), formatSpeed(String(range.max))),
        )
        .join(', '),
      envelope.length === 0 ? undefined : envelope.map(({ label }) => label).join(', '),
      formatSpeed(view.operatingPoint),
    ),
  }
}
