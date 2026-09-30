import type { Decimal } from '@/domain/value-objects/decimal'
import {
  maxInteractivityOf,
  throughputAt,
  type ThroughputCurve,
} from '@/domain/value-objects/throughput-curve'

/** 하드웨어 1종의 구성별 곡선이다. date는 측정일(YYYY-MM-DD)이다. */
export interface CurveOption {
  readonly id: string
  readonly date: string
  readonly curve: ThroughputCurve
}

/**
 * 하드웨어 1종의 구성별 곡선(프레임워크, 추측 디코딩, 분리 구성, 측정일) 중 운영점에서 사용할 곡선을 선택한다. 운영점을
 * 측정 범위에 포함하는 곡선 중 운영점의 처리량이 가장 높은 곡선을 선택하고, 처리량이 같으면, 측정일이 늦은 곡선,
 * 다음으로 목록 순서가 앞선 곡선을 선택한다. 운영점을 포함하는 곡선이 없으면, 측정 범위가 운영점에 가장 가까운 곡선을
 * 선택한다. 곡선을 합치지 않으므로, 선택한 곡선의 측정점은 모두 같은 구성의 측정값이다(SC6).
 */
export function chooseCurveAt<T extends CurveOption>(
  options: readonly T[],
  operatingPoint: Decimal,
): T | undefined {
  let best: { option: T; throughput: Decimal } | undefined
  for (const option of options) {
    if (!covers(option.curve, operatingPoint)) {
      continue
    }
    const throughput = throughputAt(option.curve, operatingPoint) as Decimal
    const order = best === undefined ? 1 : throughput.compare(best.throughput)
    if (order > 0 || (order === 0 && best !== undefined && option.date > best.option.date)) {
      best = { option, throughput }
    }
  }
  return best?.option ?? nearestRange(options, operatingPoint)
}

function covers(curve: ThroughputCurve, point: Decimal): boolean {
  const first = curve.points[0]
  return (
    first !== undefined &&
    first.interactivity.compare(point) <= 0 &&
    maxInteractivityOf(curve).compare(point) >= 0
  )
}

/** 측정 범위와 운영점의 거리가 가장 가까운 곡선이다. 거리가 같으면, 목록 순서가 앞선 곡선이다. */
function nearestRange<T extends CurveOption>(options: readonly T[], point: Decimal): T | undefined {
  let best: { option: T; distance: Decimal } | undefined
  for (const option of options) {
    const min = option.curve.points[0]?.interactivity
    if (min === undefined) {
      continue
    }
    const max = maxInteractivityOf(option.curve)
    const distance = point.compare(min) < 0 ? min.minus(point) : point.minus(max)
    if (best === undefined || distance.compare(best.distance) < 0) {
      best = { option, distance }
    }
  }
  return best?.option
}

export interface MeasuredRange {
  readonly min: Decimal
  readonly max: Decimal
}

/**
 * 모든 하드웨어의 측정 범위에 포함되는 가장 낮은 정수 응답 속도다. 응답 속도가 낮을수록 GPU당 처리량이 높으므로, 모든
 * 하드웨어를 측정값으로 비교할 수 있는 가장 경제적인 운영점이다. 공통 범위가 없거나 공통 범위에 정수가 없으면, 결과가
 * 없다.
 */
export function commonOperatingPoint(ranges: readonly MeasuredRange[]): Decimal | undefined {
  const [first, ...rest] = ranges
  if (first === undefined) {
    return undefined
  }
  let low = first.min
  let high = first.max
  for (const { min, max } of rest) {
    low = min.compare(low) > 0 ? min : low
    high = max.compare(high) < 0 ? max : high
  }
  const point = low.ceil()
  return point.compare(high) <= 0 ? point : undefined
}
