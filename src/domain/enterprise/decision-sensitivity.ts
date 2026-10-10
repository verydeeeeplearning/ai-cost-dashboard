import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import { parseEnterpriseDecimal } from './context'
import {
  DECISION_SENSITIVITY_LIMITS,
  assertDecisionDemandModel,
  decisionDemandSegment,
  evaluateDecisionDemandPoint,
  type DecisionDemandModel,
  type DecisionDemandSegment,
} from './decision-sensitivity-economics'

export interface DecisionSensitivityOptions {
  readonly points: readonly string[]
  readonly searchResolution: string
  readonly maxEvaluations?: number
}
type Point = {
  readonly value: string
  readonly segmentId: string | null
  readonly kind: 'scenario' | 'boundary_limit'
  readonly alternatives: ReturnType<typeof evaluateDecisionDemandPoint>
}
type Event = {
  readonly kind: 'crossing' | 'contact' | 'coincident_interval' | 'discontinuous_switch'
  readonly value: string
  readonly displayValue: string
  readonly lower: string
  readonly upper: string
  readonly leftDifference: string
  readonly rightDifference: string
}
function fail(field: string): never {
  throw new InvalidInputError(
    field,
    '민감도의 유효 범위·탐색 정밀도·유한 계산 상한을 확인해야 합니다.',
  )
}
function difference(point: Point, a: string, b: string) {
  const left = point.alternatives.find((v) => v.id === a)!,
    right = point.alternatives.find((v) => v.id === b)!
  return left.cost.status === 'calculated' && right.cost.status === 'calculated'
    ? right.cost.value.minus(left.cost.value).amount
    : null
}
/** 각 구간의 같은 계산기를 재실행합니다. 계단 양쪽의 한계값을 실제 시나리오와 구분합니다. */
export function calculateDecisionSensitivity(
  model: DecisionDemandModel,
  baselineId: string,
  exchangeRate: string,
  options: DecisionSensitivityOptions,
) {
  assertDecisionDemandModel(model)
  const resolution = parseEnterpriseDecimal(options.searchResolution),
    limit = options.maxEvaluations ?? DECISION_SENSITIVITY_LIMITS.maxEvaluations
  if (
    !resolution.isPositive() ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > DECISION_SENSITIVITY_LIMITS.maxEvaluations ||
    options.points.length > limit ||
    !model.segments[0]!.alternatives.some((a) => a.id === baselineId)
  )
    fail('supportLimit')
  const cache = new Map<string, Point>()
  const evaluate = (
    segment: DecisionDemandSegment | undefined,
    value: Decimal,
    kind: Point['kind'] = 'scenario',
  ) => {
    const key = `${segment?.id ?? 'outside'}:${value.toString()}:${kind}`
    let point = cache.get(key)
    if (!point) {
      if (cache.size >= limit) fail('maxEvaluations')
      point = {
        value: value.toString(),
        segmentId: segment?.id ?? null,
        kind,
        alternatives: evaluateDecisionDemandPoint(
          model,
          segment,
          value.toString(),
          exchangeRate,
          baselineId,
        ),
      }
      cache.set(key, point)
    }
    return point
  }
  const sections = model.segments.flatMap((segment) => {
    const min = Decimal.parse(segment.min),
      max = Decimal.parse(segment.max)
    const boundaries = new Map<string, Decimal>([
      [min.toString(), min],
      [max.toString(), max],
    ])
    for (const a of segment.alternatives) {
      if (typeof a.capacity !== 'object' || a.capacity.pool.capacity === null) continue
      const capacity = Decimal.parse(a.capacity.pool.capacity.value).dividedBy(
        Decimal.parse(model.demandMultiplier),
      )
      if (capacity.compare(min) > 0 && capacity.compare(max) < 0)
        boundaries.set(capacity.toString(), capacity)
    }
    const cuts = [...boundaries.values()].toSorted((a, b) => a.compare(b))
    return cuts.slice(0, -1).map((lower, i) => ({ segment, lower, upper: cuts[i + 1]! }))
  })
  for (const value of options.points) {
    const q = parseEnterpriseDecimal(value)
    if (q.isNegative()) fail('points')
    evaluate(decisionDemandSegment(model, value), q)
  }
  const pairs: {
    baselineAlternativeId: string
    alternativeId: string
    status:
      | 'none'
      | 'crossing'
      | 'multiple_crossings'
      | 'contact'
      | 'coincident'
      | 'switch_only'
      | 'undetermined'
    events: Event[]
    unresolvedSegments: string[]
  }[] = []
  const feasibleSegments = sections.map((section) => {
    const midpoint = section.lower.plus(section.upper).dividedBy(Decimal.fromInteger(2))
    const point = evaluate(section.segment, midpoint)
    return {
      segmentId: section.segment.id,
      min: section.lower.toString(),
      max: section.upper.toString(),
      includeMin: section.lower.equals(Decimal.parse(section.segment.min))
        ? section.segment.includeMin
        : false,
      includeMax: section.upper.equals(Decimal.parse(section.segment.max))
        ? section.segment.includeMax
        : true,
      alternatives: point.alternatives.map((a) => ({
        id: a.id,
        capacity: a.capacity,
        costStatus: a.cost.status,
      })),
      interpolation: point.alternatives.every((a) => a.cost.status === 'calculated')
        ? ('continuous_with_fixed_inputs' as const)
        : ('unavailable' as const),
    }
  })
  const breakpoints = model.segments.slice(1).map((next, i) => {
    const value = Decimal.parse(next.min),
      previous = model.segments[i]!
    const left = evaluate(previous, value, 'boundary_limit'),
      right = evaluate(next, value, 'boundary_limit')
    return {
      value: value.toString(),
      leftSegmentId: previous.id,
      rightSegmentId: next.id,
      alternatives: left.alternatives.map((a, index) => {
        const b = right.alternatives[index]!
        return {
          id: a.id,
          continuity:
            a.cost.status !== 'calculated' || b.cost.status !== 'calculated'
              ? ('unknown' as const)
              : a.cost.value.equals(b.cost.value)
                ? ('continuous' as const)
                : ('discontinuous' as const),
        }
      }),
    }
  })
  for (const alternative of model.segments[0]!.alternatives.filter((a) => a.id !== baselineId)) {
    const events: Event[] = [],
      unresolvedSegments: string[] = []
    const add = (
      kind: Event['kind'],
      value: Decimal,
      lower: Decimal,
      upper: Decimal,
      left: Decimal,
      right: Decimal,
    ) => {
      events.push({
        kind,
        value: value.toString(),
        displayValue: value.toFixed(2),
        lower: lower.toString(),
        upper: upper.toString(),
        leftDifference: left.toString(),
        rightDifference: right.toString(),
      })
    }
    for (const section of sections) {
      let lower = section.lower,
        upper = section.upper
      // 용량을 넘는 구간은 근거 없는 직선 비용으로 연결하지 않습니다.
      const mid = lower.plus(upper).dividedBy(Decimal.fromInteger(2)),
        middle = evaluate(section.segment, mid)
      if (difference(middle, baselineId, alternative.id) === null) {
        unresolvedSegments.push(`${section.segment.id}:${lower}:${upper}`)
        continue
      }
      let dl = difference(
          evaluate(section.segment, lower, 'boundary_limit'),
          baselineId,
          alternative.id,
        ),
        du = difference(
          evaluate(section.segment, upper, 'boundary_limit'),
          baselineId,
          alternative.id,
        )
      if (dl === null || du === null) {
        unresolvedSegments.push(`${section.segment.id}:${lower}:${upper}`)
        continue
      }
      if (dl.isZero() && du.isZero()) {
        add('coincident_interval', lower, lower, upper, dl, du)
        continue
      }
      if (dl.compare(Decimal.ZERO) * du.compare(Decimal.ZERO) >= 0) continue
      let iterations = 0
      while (upper.minus(lower).compare(resolution) > 0) {
        if (++iterations > DECISION_SENSITIVITY_LIMITS.maxSearchIterations) fail('searchIterations')
        const q = lower.plus(upper).dividedBy(Decimal.fromInteger(2))
        if (q.equals(lower) || q.equals(upper)) break
        const delta = difference(evaluate(section.segment, q), baselineId, alternative.id)
        if (delta === null) fail('unexpectedUnknown')
        if (delta.isZero()) {
          lower = q
          upper = q
          dl = delta
          du = delta
          break
        }
        if (dl.compare(Decimal.ZERO) === delta.compare(Decimal.ZERO)) {
          lower = q
          dl = delta
        } else {
          upper = q
          du = delta
        }
      }
      const crossingValue = lower.plus(upper).dividedBy(Decimal.fromInteger(2))
      evaluate(section.segment, crossingValue)
      add('crossing', crossingValue, lower, upper, dl, du)
    }
    for (const [segment, q] of [
      [model.segments[0]!, Decimal.parse(model.segments[0]!.min)],
      [model.segments.at(-1)!, Decimal.parse(model.segments.at(-1)!.max)],
    ] as const) {
      const endpoint = difference(evaluate(segment, q), baselineId, alternative.id)
      const inside = difference(
        evaluate(
          segment,
          Decimal.parse(segment.min)
            .plus(Decimal.parse(segment.max))
            .dividedBy(Decimal.fromInteger(2)),
        ),
        baselineId,
        alternative.id,
      )
      if (endpoint?.isZero() && inside && !inside.isZero())
        add('contact', q, q, q, endpoint, inside)
    }
    for (let i = 1; i < model.segments.length; i++) {
      const previous = model.segments[i - 1]!,
        next = model.segments[i]!,
        q = Decimal.parse(next.min)
      const left = difference(evaluate(previous, q, 'boundary_limit'), baselineId, alternative.id),
        right = difference(evaluate(next, q, 'boundary_limit'), baselineId, alternative.id)
      if (left === null || right === null) continue
      if (!left.equals(right)) {
        if (left.compare(Decimal.ZERO) * right.compare(Decimal.ZERO) < 0)
          add('discontinuous_switch', q, q, q, left, right)
      } else if (left.isZero()) {
        const before = difference(
          evaluate(previous, Decimal.parse(previous.min).plus(q).dividedBy(Decimal.fromInteger(2))),
          baselineId,
          alternative.id,
        )
        const after = difference(
          evaluate(next, Decimal.parse(next.max).plus(q).dividedBy(Decimal.fromInteger(2))),
          baselineId,
          alternative.id,
        )
        if (before && after && !before.isZero() && !after.isZero())
          add(
            before.compare(Decimal.ZERO) === after.compare(Decimal.ZERO) ? 'contact' : 'crossing',
            q,
            q,
            q,
            before,
            after,
          )
      }
    }
    events.sort((a, b) => Decimal.parse(a.value).compare(Decimal.parse(b.value)))
    const crossings = events.filter((v) => v.kind === 'crossing').length
    pairs.push({
      baselineAlternativeId: baselineId,
      alternativeId: alternative.id,
      status: unresolvedSegments.length
        ? 'undetermined'
        : crossings > 1
          ? 'multiple_crossings'
          : crossings === 1
            ? 'crossing'
            : events.some((v) => v.kind === 'contact')
              ? 'contact'
              : events.some((v) => v.kind === 'coincident_interval')
                ? 'coincident'
                : events.some((v) => v.kind === 'discontinuous_switch')
                  ? 'switch_only'
                  : 'none',
      events,
      unresolvedSegments,
    })
  }
  return {
    engineVersion: 'decision-sensitivity-search/1' as const,
    interpretation: 'conditional_cost' as const,
    costScope: 'direct_only' as const,
    selectionRecommended: false as const,
    syntheticDependency: model.dataMode === 'demo' || model.syntheticDependency,
    points: [...cache.values()],
    pairs,
    feasibleSegments,
    breakpoints,
    evaluations: cache.size,
    supportLimits: { ...DECISION_SENSITIVITY_LIMITS, maxEvaluations: limit },
  }
}
