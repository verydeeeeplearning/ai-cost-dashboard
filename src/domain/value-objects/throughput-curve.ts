import { InvalidInputError } from '@/domain/errors/domain-error'
import type { Decimal } from './decimal'

export interface ThroughputPoint {
  /** 응답 속도(사용자당 초당 토큰)다. */
  readonly interactivity: Decimal
  /** 이 응답 속도에서 GPU 1개의 처리량이다. 단위는 곡선을 사용하는 쪽이 정한다. */
  readonly throughput: Decimal
}

/** 응답 속도별 GPU 처리량 측정점이다. 측정점은 응답 속도가 낮은 순서다. */
export interface ThroughputCurve {
  readonly points: readonly ThroughputPoint[]
}

const FIELD = 'throughputCurve'

/** 측정점을 응답 속도가 낮은 순서로 정렬해 처리량 곡선을 만든다. */
export function createThroughputCurve(points: readonly ThroughputPoint[]): ThroughputCurve {
  const curve: ThroughputCurve = {
    points: Object.freeze(
      points
        .toSorted((left, right) => left.interactivity.compare(right.interactivity))
        .map(({ interactivity, throughput }) => Object.freeze({ interactivity, throughput })),
    ),
  }
  validateThroughputCurve(curve)
  return Object.freeze(curve)
}

/**
 * 처리량 곡선의 규칙을 확인한다. 측정점이 1개 이상이고, 응답 속도와 처리량이 0보다 커야 한다.
 * 또한 측정점은 응답 속도가 낮은 순서이고 응답 속도가 겹치지 않아야 하며, 응답 속도가 높을수록 처리량이
 * 같거나 낮아야 한다. 사용자당 응답 속도를 높이면 동시에 처리하는 요청 수가 줄기 때문이다.
 */
export function validateThroughputCurve(curve: ThroughputCurve): void {
  if (curve.points.length === 0) {
    throw new InvalidInputError(FIELD, '처리량 곡선에는 측정점이 1개 이상 필요하다.')
  }
  curve.points.forEach((point, index) => {
    if (!point.interactivity.isPositive() || !point.throughput.isPositive()) {
      throw new InvalidInputError(
        FIELD,
        `측정점의 응답 속도와 처리량은 0보다 커야 한다: ${point.interactivity}, ${point.throughput}`,
      )
    }
    const previous = curve.points[index - 1]
    if (previous === undefined) {
      return
    }
    const order = previous.interactivity.compare(point.interactivity)
    if (order === 0) {
      throw new InvalidInputError(
        FIELD,
        `응답 속도가 같은 측정점이 두 번 있다: ${point.interactivity}`,
      )
    }
    if (order > 0) {
      throw new InvalidInputError(FIELD, '측정점은 응답 속도가 낮은 순서여야 한다.')
    }
    if (point.throughput.compare(previous.throughput) > 0) {
      throw new InvalidInputError(
        FIELD,
        `응답 속도가 높을수록 처리량이 같거나 낮아야 한다: ${point.interactivity}`,
      )
    }
  })
}

/**
 * 응답 속도의 처리량이다. 측정점 사이는 선형 보간한다. 가장 빠른 측정점보다 빠른 응답 속도는 측정 범위를
 * 벗어나므로 값이 없다. 반면 가장 느린 측정점보다 느린 응답 속도는 가장 느린 측정점의 처리량을 사용한다.
 * 응답 속도가 낮을수록 처리량이 같거나 높으므로, 이 값은 처리량을 크게 잡지 않는 보수적인 가정이다.
 */
export function throughputAt(curve: ThroughputCurve, interactivity: Decimal): Decimal | undefined {
  const [first, ...rest] = curve.points
  if (first === undefined || interactivity.compare(first.interactivity) <= 0) {
    return first?.throughput
  }
  let lower = first
  for (const upper of rest) {
    if (interactivity.compare(upper.interactivity) <= 0) {
      // 두 측정점의 처리량을 응답 속도까지의 거리에 반비례하는 비중으로 더하고, 나눗셈은 마지막에 한 번만 한다.
      return lower.throughput
        .times(upper.interactivity.minus(interactivity))
        .plus(upper.throughput.times(interactivity.minus(lower.interactivity)))
        .dividedBy(upper.interactivity.minus(lower.interactivity))
    }
    lower = upper
  }
  return undefined
}

/**
 * 측정 범위(가장 느린 측정점부터 가장 빠른 측정점까지) 안의 응답 속도의 처리량이다. 측정점 사이는 선형 보간하고,
 * 측정 범위 밖이면, 값이 없다. 하드웨어 대안의 측정 곡선은 측정 범위 밖의 처리량을 추정하지 않으므로, 가장 느린
 * 측정점의 처리량을 보수적으로 적용하는 `throughputAt`과 달리 가장 느린 측정점보다 느린 응답 속도도 값이 없다.
 */
export function throughputWithinRange(
  curve: ThroughputCurve,
  interactivity: Decimal,
): Decimal | undefined {
  const first = curve.points[0]
  if (first === undefined || interactivity.compare(first.interactivity) < 0) {
    return undefined
  }
  return throughputAt(curve, interactivity)
}

/** 곡선의 최대 응답 속도다. 가장 빠른 측정점의 응답 속도다. */
export function maxInteractivityOf(curve: ThroughputCurve): Decimal {
  const last = curve.points.at(-1)
  if (last === undefined) {
    throw new InvalidInputError(FIELD, '처리량 곡선에는 측정점이 1개 이상 필요하다.')
  }
  return last.interactivity
}
