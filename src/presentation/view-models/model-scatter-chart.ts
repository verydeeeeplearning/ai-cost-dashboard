import type {
  ModelPerformancePointDto,
  ModelPerformanceScoreDto,
  ModelPerformanceViewDto,
} from '@/application/dtos/model-performance-view'
import type { QualityTier } from '@/application/dtos/scenario-input'
import type { ModelPerformanceMetric } from '@/application/reference-data/model-performance-snapshot'
import { COPY } from '@/presentation/copy'
import { formatMoneyFull, tierLabel } from './format'

// 모델 성능 비교 산점도의 설정이다. 그래프 라이브러리와 관계없는 형태로 만들고, 컴포넌트가 라이브러리 설정으로
// 바꾼다. 좌표는 화면 표시에만 사용하는 부동소수점이다.

const TIERS: readonly QualityTier[] = ['basic', 'balanced', 'flagship']

/** 품질 등급별 점 색 토큰이다. 색을 구분하기 어려워도, 정보 상자와 표에서 등급 이름을 함께 표시한다. */
export const TIER_COLORS: Readonly<Record<QualityTier, string>> = Object.freeze({
  basic: '--series-3',
  balanced: '--series-1',
  flagship: '--series-6',
})

export interface ScatterTooltip {
  readonly model: string
  readonly tier: string
  readonly score: string
  readonly price: string
  readonly priceSource: string
  readonly performanceSource: string
}

export interface ScatterPointSpec {
  readonly modelId: string
  readonly name: string
  readonly x: number
  readonly y: number
  readonly low?: number
  readonly high?: number
  readonly tier: QualityTier | null
  readonly color: string
  readonly selected: boolean
  readonly onFrontier: boolean
  readonly tooltip: ScatterTooltip
}

export interface ModelScatterSpec {
  readonly xAxis: { readonly label: string; readonly scale: 'log' }
  readonly yAxis: { readonly label: string }
  readonly points: readonly ScatterPointSpec[]
  /** 파레토 선의 점을 혼합 단가 순서로 연결한 선이다. */
  readonly frontier: readonly { readonly x: number; readonly y: number }[]
  readonly tiers: readonly {
    readonly tier: QualityTier | null
    readonly label: string
    readonly color: string
  }[]
  /** 화면 낭독기용 요약이다. */
  readonly summary: string
}

/** 모델 성능 비교 결과로 산점도 설정을 만든다. 혼합 단가가 없는 모델은 로그 척도에 놓을 수 없으므로 제외한다. */
export function modelScatterSpec(view: ModelPerformanceViewDto): ModelScatterSpec {
  const copy = COPY.modelsPage
  const metric = metricOf(view)
  const workload = view.workloads.find(({ id }) => id === view.workloadId)
  const points = view.points.flatMap((point) =>
    point.blendedPricePerMillion === undefined ||
    Number(point.blendedPricePerMillion.amount) <= 0 ||
    !Number.isFinite(Number(point.blendedPricePerMillion.amount)) ||
    !Number.isFinite(Number(point.score.value))
      ? []
      : [pointSpec(view, metric, point)],
  )
  const frontierNames = points.filter(({ onFrontier }) => onFrontier).map(({ name }) => name)
  return {
    xAxis: { label: copy.xAxis, scale: 'log' },
    yAxis: { label: copy.metricLabels[metric.id] ?? metric.name },
    points,
    frontier: points
      .filter(({ onFrontier }) => onFrontier)
      .map(({ x, y }) => ({ x, y }))
      .toSorted((left, right) => left.x - right.x),
    tiers: [
      ...TIERS.map((tier) => ({ tier, label: tierLabel(tier), color: TIER_COLORS[tier] })),
      ...(points.some(({ tier }) => tier === null)
        ? [{ tier: null, label: tierLabel(null), color: '--muted' }]
        : []),
    ],
    summary: copy.summary(
      workload?.name ?? view.workloadId ?? '업무 조건 미입력',
      points.length,
      frontierNames.length === 0 ? copy.noFrontier : frontierNames.join(', '),
    ),
  }
}

/** 선택한 지표의 정의다. 결과에 없으면 이름만 있는 지수로 본다. */
export function metricOf(view: ModelPerformanceViewDto): ModelPerformanceMetric {
  return (
    view.metrics.find(({ id }) => id === view.metric) ?? {
      id: view.metric,
      name: view.metric,
      kind: 'index',
    }
  )
}

/** 지표 값의 표기다. 정답률은 백분율(소수 첫째 자리), 지수는 소수 둘째 자리까지 표시한다. */
export function scoreValueText(metric: ModelPerformanceMetric, value: string): string {
  const number = Number(value)
  return metric.kind === 'accuracy'
    ? `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(number * 100)}%`
    : new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(number)
}

/** 지표 이름과 값이다. 신뢰 구간이 있으면 함께 표시한다. */
export function scoreText(metric: ModelPerformanceMetric, score: ModelPerformanceScoreDto): string {
  const value = `${metric.name} ${scoreValueText(metric, score.value)}`
  return score.low === undefined || score.high === undefined
    ? value
    : COPY.modelsPage.tooltip.interval(
        value,
        scoreValueText(metric, score.low),
        scoreValueText(metric, score.high),
      )
}

function pointSpec(
  view: ModelPerformanceViewDto,
  metric: ModelPerformanceMetric,
  point: ModelPerformancePointDto,
): ScatterPointSpec {
  const copy = COPY.modelsPage.tooltip
  const blended = point.blendedPricePerMillion!
  return {
    modelId: point.modelId,
    name: point.name,
    x: Number(blended.amount),
    y: Number(point.score.value),
    ...(point.score.low === undefined || point.score.high === undefined
      ? {}
      : { low: Number(point.score.low), high: Number(point.score.high) }),
    tier: point.qualityTier,
    color: point.qualityTier === null ? '--muted' : TIER_COLORS[point.qualityTier],
    selected: point.selected,
    onFrontier: point.onFrontier,
    tooltip: {
      model: copy.model(point.name, point.company),
      tier: copy.tier(
        tierLabel(point.qualityTier),
        point.weights === null
          ? COPY.catalogPage.unconfirmedWeights
          : COPY.catalogPage.weights[point.weights],
      ),
      score: scoreText(metric, point.score),
      price: copy.price(
        formatMoneyFull(blended),
        formatMoneyFull(point.price.inputPerMillion),
        formatMoneyFull(point.price.outputPerMillion),
      ),
      priceSource: copy.priceSource(view.price.title, view.price.priceAsOf, point.price.sourceRef),
      performanceSource: copy.performanceSource(
        view.source.name,
        view.source.license,
        view.source.retrievedAt,
      ),
    },
  }
}
