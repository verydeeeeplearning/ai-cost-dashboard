import { InvalidInputError } from '../errors/domain-error'
import { Decimal } from '../value-objects/decimal'
import { parseEnterpriseDecimal } from './context'
import {
  DECISION_SENSITIVITY_LIMITS,
  type DecisionDemandModel,
} from './decision-sensitivity-economics'
import {
  DECISION_MULTI_AXIS_ENGINE_VERSION,
  evaluateDecisionAxisPoint,
  type DecisionAxisComponentScope,
  type DecisionAxisScenario,
  type DecisionSensitivityAxis,
} from './decision-multi-axis-sensitivity'

export interface DecisionAxisSearchOptions {
  readonly axis: DecisionSensitivityAxis
  readonly values: readonly string[]
  readonly searchResolution: string | null
  readonly min: string | null
  readonly max: string | null
  readonly baseScenario: DecisionAxisScenario
  readonly scenarios: readonly DecisionAxisScenario[]
}
const fail = (): never => {
  throw new InvalidInputError('axis', '고정 축 범위와 계산 상한에 맞는 입력이 필요합니다.')
}
/** 조합은 독립점이며, 숫자 축의 미산정 구간을 가로질러 교차점을 보간하지 않습니다. */
export function calculateDecisionAxisSensitivity(
  model: DecisionDemandModel,
  scope: DecisionAxisComponentScope,
  baselineId: string,
  options: DecisionAxisSearchOptions,
) {
  const discrete = options.axis === 'assumption_scenarios'
  const resolution =
    options.searchResolution === null ? null : parseEnterpriseDecimal(options.searchResolution)
  const min = options.min === null ? null : parseEnterpriseDecimal(options.min)
  const max = options.max === null ? null : parseEnterpriseDecimal(options.max)
  if (
    discrete
      ? options.values.length !== 0 ||
        resolution !== null ||
        options.scenarios.length < 1 ||
        options.scenarios.length > 32
      : !resolution?.isPositive() ||
        !min ||
        !max ||
        min.compare(max) > 0 ||
        options.values.length < 1 ||
        options.values.length > 32
  )
    fail()
  type Point = {
    value: string
    segmentId: string | null
    kind: 'scenario'
    alternatives: ReturnType<typeof evaluateDecisionAxisPoint>
  }
  const cache = new Map<string, Point>()
  const evaluate = (value: string, supplied?: DecisionAxisScenario): Point => {
    const normalized = parseEnterpriseDecimal(value).toString()
    const previous = cache.get(normalized)
    if (previous) return previous
    if (cache.size >= DECISION_SENSITIVITY_LIMITS.maxEvaluations) fail()
    if (
      !discrete &&
      (parseEnterpriseDecimal(normalized).compare(min!) < 0 ||
        parseEnterpriseDecimal(normalized).compare(max!) > 0)
    )
      fail()
    const scenario = supplied ?? {
      ...options.baseScenario,
      ...(options.axis === 'wage_multiplier'
        ? { wageMultiplier: normalized }
        : options.axis === 'fx_rate'
          ? { usdFxRate: normalized }
          : { gpuUtilization: normalized }),
    }
    const point: Point = {
      value: normalized,
      segmentId: 'fixed-axis',
      kind: 'scenario',
      alternatives: evaluateDecisionAxisPoint(model, scope, scenario, baselineId),
    }
    cache.set(normalized, point)
    return point
  }
  if (discrete) options.scenarios.forEach((s, i) => evaluate(String(i), s))
  else {
    options.values.forEach((v) => evaluate(v))
    evaluate(min!.toString())
    evaluate(max!.toString())
  }
  const difference = (point: Point, id: string) => {
    const a = point.alternatives.find((v) => v.id === baselineId),
      b = point.alternatives.find((v) => v.id === id)
    if (!a || !b) return fail()
    return a.cost.status === 'calculated' && b.cost.status === 'calculated'
      ? b.cost.value.minus(a.cost.value).amount
      : null
  }
  const ordered = () =>
    [...cache.values()].sort((a, b) =>
      parseEnterpriseDecimal(a.value).compare(parseEnterpriseDecimal(b.value)),
    )
  type Event = {
    kind: 'crossing' | 'contact' | 'coincident_interval' | 'discontinuous_switch'
    value: string
    displayValue: string
    lower: string
    upper: string
    leftDifference: string
    rightDifference: string
  }
  const pairs = ordered()[0]!
    .alternatives.filter((a) => a.id !== baselineId)
    .map((a) => {
      const events: Event[] = [],
        unresolvedSegments: string[] = []
      if (!discrete) {
        const points = ordered()
        for (let i = 1; i < points.length; i++) {
          let lower = parseEnterpriseDecimal(points[i - 1]!.value),
            upper = parseEnterpriseDecimal(points[i]!.value)
          let dl = difference(points[i - 1]!, a.id),
            du = difference(points[i]!, a.id)
          if (dl === null || du === null) {
            unresolvedSegments.push(`fixed-axis:${lower}:${upper}`)
            continue
          }
          if (dl.isZero() && du.isZero()) {
            events.push({
              kind: 'coincident_interval',
              value: lower.toString(),
              displayValue: lower.toString(),
              lower: lower.toString(),
              upper: upper.toString(),
              leftDifference: '0',
              rightDifference: '0',
            })
            continue
          }
          if (dl.isZero() || du.isZero()) {
            const value = (dl.isZero() ? lower : upper).toString()
            if (!events.some((event) => event.kind === 'contact' && event.value === value))
              events.push({
                kind: 'contact',
                value,
                displayValue: value,
                lower: value,
                upper: value,
                leftDifference: dl.toString(),
                rightDifference: du.toString(),
              })
            continue
          }
          if (dl.compare(Decimal.ZERO) * du.compare(Decimal.ZERO) >= 0) continue
          let blocked = false
          for (let n = 0; upper.minus(lower).compare(resolution!) > 0; n++) {
            if (n >= DECISION_SENSITIVITY_LIMITS.maxSearchIterations) fail()
            const middle = lower.plus(upper).dividedBy(Decimal.fromInteger(2)),
              delta = difference(evaluate(middle.toString()), a.id)
            if (delta === null) {
              blocked = true
              break
            }
            if (delta.isZero()) {
              lower = middle
              upper = middle
              dl = delta
              du = delta
              break
            }
            if (delta.compare(Decimal.ZERO) === dl.compare(Decimal.ZERO)) {
              lower = middle
              dl = delta
            } else {
              upper = middle
              du = delta
            }
          }
          if (blocked) {
            unresolvedSegments.push(`fixed-axis:${lower}:${upper}`)
            continue
          }
          const value = lower.plus(upper).dividedBy(Decimal.fromInteger(2)).toString()
          events.push({
            kind: 'crossing',
            value,
            displayValue: value,
            lower: lower.toString(),
            upper: upper.toString(),
            leftDifference: dl.toString(),
            rightDifference: du.toString(),
          })
        }
      }
      if (discrete && ordered().some((p) => difference(p, a.id) === null))
        unresolvedSegments.push('declared-scenarios')
      if (!discrete && ordered().length === 1 && difference(ordered()[0]!, a.id) === null)
        unresolvedSegments.push(`fixed-axis:${ordered()[0]!.value}:${ordered()[0]!.value}`)
      const status:
        'undetermined' | 'multiple_crossings' | 'crossing' | 'contact' | 'coincident' | 'none' =
        unresolvedSegments.length
          ? 'undetermined'
          : events.filter((e) => e.kind === 'crossing').length > 1
            ? 'multiple_crossings'
            : events.some((e) => e.kind === 'crossing')
              ? 'crossing'
              : events.some((e) => e.kind === 'contact')
                ? 'contact'
                : events.some((e) => e.kind === 'coincident_interval')
                  ? 'coincident'
                  : 'none'
      return {
        baselineAlternativeId: baselineId,
        alternativeId: a.id,
        status,
        events,
        unresolvedSegments,
      }
    })
  const points = ordered()
  const feasibleSegments = discrete
    ? []
    : points.slice(1).map((p, i) => ({
        segmentId: 'fixed-axis',
        min: points[i]!.value,
        max: p.value,
        includeMin: true,
        includeMax: true,
        alternatives: p.alternatives.map((a) => ({
          id: a.id,
          capacity: a.capacity,
          costStatus:
            a.cost.status === 'calculated' ? ('calculated' as const) : ('unknown' as const),
        })),
        interpolation:
          p.alternatives.every((a) => a.cost.status === 'calculated') &&
          points[i]!.alternatives.every((a) => a.cost.status === 'calculated')
            ? ('continuous_with_fixed_inputs' as const)
            : ('unavailable' as const),
      }))
  return {
    engineVersion: DECISION_MULTI_AXIS_ENGINE_VERSION,
    interpretation: 'conditional_cost' as const,
    costScope: 'direct_only' as const,
    selectionRecommended: false as const,
    syntheticDependency: model.dataMode === 'demo' || model.syntheticDependency,
    points,
    pairs,
    feasibleSegments,
    breakpoints: [],
    evaluations: cache.size,
    supportLimits: { ...DECISION_SENSITIVITY_LIMITS },
  }
}
