import type { Decimal } from '@/domain/value-objects/decimal'
import {
  createThroughputCurve,
  type ThroughputCurve,
  type ThroughputPoint,
} from '@/domain/value-objects/throughput-curve'

/** 벤치마크 곡선의 최대 측정점 수다. 넘으면, 균등 간격으로 줄인다. */
export const MAX_BENCHMARK_CURVE_POINTS = 64

export interface MeasuredPoint {
  readonly interactivity: Decimal
  readonly throughput: Decimal
}

export interface Frontier<T extends MeasuredPoint> {
  /** 응답 속도가 낮은 순서의 비지배점이다. */
  readonly kept: readonly T[]
  readonly excluded: readonly T[]
}

/**
 * 비지배점(파레토 경계)을 선택한다. 응답 속도가 같거나 더 빠른 측정점의 처리량이 같거나 높으면, 해당 측정점으로 같은
 * 목표를 더 적은 GPU로 처리할 수 있으므로, 제외한다. 따라서 남은 점은 응답 속도가 높을수록 처리량이 낮다. 같은 응답
 * 속도의 측정점은 처리량이 높은 점을 남긴다.
 */
export function paretoFrontier<T extends MeasuredPoint>(points: readonly T[]): Frontier<T> {
  const ordered = points.toSorted(
    (left, right) =>
      right.interactivity.compare(left.interactivity) || right.throughput.compare(left.throughput),
  )
  const kept: T[] = []
  const excluded: T[] = []
  for (const point of ordered) {
    const fastest = kept.at(-1)
    if (fastest !== undefined && point.throughput.compare(fastest.throughput) <= 0) {
      excluded.push(point)
    } else {
      kept.push(point)
    }
  }
  return { kept: kept.toReversed(), excluded }
}

export interface SelectedCurve<T extends MeasuredPoint> {
  readonly curve: ThroughputCurve
  /** 곡선에 사용한 측정점이다. 응답 속도가 낮은 순서다. */
  readonly points: readonly T[]
  /** 지배점이라 제외한 측정점 수다. */
  readonly dominatedCount: number
  /** 측정점 수 한도를 넘어 줄인 측정점 수다. */
  readonly reducedCount: number
}

/**
 * 벤치마크 측정점으로 처리량 곡선을 만든다. 비지배점만 남기고, 한도를 넘으면, 가장 느린 점과 가장 빠른 점을 포함해
 * 균등 간격으로 줄인다. 결과 곡선은 기존 처리량 곡선 규칙(createThroughputCurve)을 통과한다.
 */
export function selectBenchmarkCurve<T extends MeasuredPoint>(
  points: readonly T[],
  maxPoints: number = MAX_BENCHMARK_CURVE_POINTS,
): SelectedCurve<T> {
  const { kept, excluded } = paretoFrontier(points)
  const reduced = kept.length > maxPoints ? evenlySpaced(kept, maxPoints) : kept
  const curvePoints: ThroughputPoint[] = reduced.map(({ interactivity, throughput }) => ({
    interactivity,
    throughput,
  }))
  return Object.freeze({
    curve: createThroughputCurve(curvePoints),
    points: Object.freeze([...reduced]),
    dominatedCount: excluded.length,
    reducedCount: kept.length - reduced.length,
  })
}

/** 첫 점과 마지막 점을 포함해 균등 간격의 색인으로 count개를 선택한다. */
function evenlySpaced<T>(items: readonly T[], count: number): T[] {
  const last = items.length - 1
  const indexes = new Set(
    Array.from({ length: count }, (_, index) => Math.round((index * last) / (count - 1))),
  )
  return [...indexes].map((index) => items[index] as T)
}
