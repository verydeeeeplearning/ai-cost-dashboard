import { Decimal } from '@/domain/value-objects/decimal'
import type { DecisionCostGraphsDto } from '../decision-cost-graphs'
import type { evaluateDecisionSensitivity } from '../use-cases/evaluate-decision-sensitivity'
import type { EnterpriseCostValueDto } from '../dtos/context'
import type { DecisionMultiAxisSensitivityDocument } from '../dtos/decision-sensitivity-axes'

type SensitivityDocument =
  Awaited<ReturnType<typeof evaluateDecisionSensitivity>> | DecisionMultiAxisSensitivityDocument
type Pins = readonly DecisionCostGraphsDto['inputManifest']['pins'][number][]
export function analysisCostValue(
  amount: string | null,
  partial: string | null,
  currency: string,
): EnterpriseCostValueDto {
  return amount !== null
    ? { status: 'calculated', value: { amount, currency } }
    : {
        status: 'unknown',
        reasonCode: 'ANALYSIS_COST_UNCONFIRMED',
        missingFields: [],
        ...(partial === null ? {} : { knownPartial: { amount: partial, currency } }),
      }
}
const moneyOf = (cost: EnterpriseCostValueDto) =>
  cost.status === 'calculated'
    ? cost.value
    : cost.status === 'unknown'
      ? cost.knownPartial
      : undefined
function spanScale(values: readonly Decimal[]) {
  const min = values.reduce((a, v) => (v.compare(a) < 0 ? v : a), Decimal.ZERO),
    max = values.reduce((a, v) => (v.compare(a) > 0 ? v : a), Decimal.ZERO),
    range = max.minus(min)
  return (value: Decimal) =>
    range.isZero()
      ? 0
      : Number(value.minus(min).dividedBy(range).times(Decimal.fromInteger(100)).toString())
}
/** 서버 기여·잔차 원값은 유지하고 누적 위치만 표시 좌표로 계산합니다. */
export function decisionWaterfallChart(document: DecisionCostGraphsDto) {
  type Row = {
    key: string
    cost: EnterpriseCostValueDto
    from: Decimal | null
    to: Decimal | null
    pins: Pins
    reason: 'already_included' | 'unconfirmed' | null
  }
  const value = document.result.waterfall,
    currency = value.currency
  const rows: Row[] = [
    {
      key: 'opening',
      cost: analysisCostValue(value.opening, value.openingKnownPartial, currency),
      from: null,
      to: null,
      pins: document.inputManifest.openingPins,
      reason: null,
    },
  ]
  let cursor = value.opening === null ? null : Decimal.parse(value.opening)
  for (const step of value.steps) {
    const included =
      step.reasonCodes.length > 0 && step.reasonCodes.every((v) => v === 'ALREADY_INCLUDED')
    const cost: EnterpriseCostValueDto = included
      ? { status: 'not_applicable', reasonCode: 'ALREADY_INCLUDED' }
      : analysisCostValue(step.amount, step.knownPartial, currency)
    const amount = moneyOf(cost),
      from = cursor,
      to = cursor && amount ? cursor.plus(Decimal.parse(amount.amount)) : null
    rows.push({
      key: step.factor,
      cost,
      from,
      to,
      pins: step.groups.flatMap((g) => g.sources),
      reason: included ? 'already_included' : step.amount === null ? 'unconfirmed' : null,
    })
    if (to) cursor = to
  }
  const residual = value.residual === null ? null : Decimal.parse(value.residual)
  rows.push({
    key: 'residual',
    cost: analysisCostValue(value.residual, null, currency),
    from: cursor,
    to: cursor && residual ? cursor.plus(residual) : null,
    pins: document.inputManifest.pins,
    reason: null,
  })
  rows.push({
    key: 'closing',
    cost: analysisCostValue(value.closing, value.closingKnownPartial, currency),
    from: null,
    to: null,
    pins: document.inputManifest.closingPins,
    reason: null,
  })
  const located = rows.map((row) => {
    const amount = moneyOf(row.cost)
    return {
      ...row,
      from: row.from ?? (amount ? Decimal.ZERO : null),
      to: row.to ?? (amount ? Decimal.parse(amount.amount) : null),
    }
  })
  const scale = spanScale(located.flatMap((r) => (r.from && r.to ? [r.from, r.to] : [])))
  return {
    zero: scale(Decimal.ZERO),
    rows: located.map(({ from, to, ...row }) => ({
      ...row,
      bar:
        from && to
          ? {
              left: Math.min(scale(from), scale(to)),
              width: Math.abs(scale(to) - scale(from)),
              isZero: from.equals(to),
            }
          : null,
    })),
  }
}
/** 같은 명시 구간에서만 선을 연결합니다. 미산정 지점은 0 좌표와 선으로 바꾸지 않습니다. */
export function decisionSensitivityPlot(document: SensitivityDocument) {
  const { points, feasibleSegments } = document.result,
    ids = document.inputManifest.policy.alternativeIds
  const qValues =
      document.format === 'ai-cost-dashboard/decision-multi-axis-sensitivity' &&
      document.inputManifest.axis.axis === 'assumption_scenarios'
        ? points.map((point) => Decimal.parse(point.value))
        : document.inputManifest.breakpointPolicy.segments.flatMap((s) => [
            Decimal.parse(s.min),
            Decimal.parse(s.max),
          ]),
    qMin = qValues.reduce((a, v) => (v.compare(a) < 0 ? v : a)),
    qMax = qValues.reduce((a, v) => (v.compare(a) > 0 ? v : a))
  const x = (value: string) =>
    qMax.equals(qMin)
      ? 350
      : 60 +
        Number(
          Decimal.parse(value)
            .minus(qMin)
            .dividedBy(qMax.minus(qMin))
            .times(Decimal.fromInteger(580))
            .toString(),
        )
  const costs = points.flatMap((p) =>
      p.alternatives.flatMap((a) =>
        a.cost.status === 'calculated' ? [Decimal.parse(a.cost.value.amount)] : [],
      ),
    ),
    yScale = spanScale(costs),
    y = (amount: string) => 245 - yScale(Decimal.parse(amount)) * 2
  const curves = feasibleSegments.flatMap((s, sectionIndex) =>
    ids.flatMap((id, alternativeIndex) => {
      if (s.alternatives.find((a) => a.id === id)?.costStatus !== 'calculated') return []
      const selected = points
        .filter(
          (p) =>
            p.segmentId === s.segmentId &&
            Decimal.parse(p.value).compare(Decimal.parse(s.min)) >= 0 &&
            Decimal.parse(p.value).compare(Decimal.parse(s.max)) <= 0,
        )
        .toSorted((a, b) => Decimal.parse(a.value).compare(Decimal.parse(b.value)))
      const runs: string[][] = [[]]
      for (const p of selected) {
        const a = p.alternatives.find((v) => v.id === id)
        if (a?.cost.status === 'calculated')
          runs.at(-1)!.push(`${x(p.value)},${y(a.cost.value.amount)}`)
        else if (runs.at(-1)!.length) runs.push([])
      }
      return runs
        .filter((run) => run.length > 1)
        .map((run, runIndex) => ({
          key: `${sectionIndex}:${id}:${runIndex}`,
          segmentId: s.segmentId,
          alternativeId: id,
          seriesIndex: alternativeIndex,
          coordinates: run.join(' '),
        }))
    }),
  )
  const dots = points.flatMap((p, index) =>
    p.alternatives.flatMap((a, i) =>
      a.cost.status !== 'calculated' || p.segmentId === null
        ? []
        : [
            {
              pointIndex: index,
              alternativeIndex: i,
              alternativeId: a.id,
              value: p.value,
              kind: p.kind,
              x: x(p.value),
              y: y(a.cost.value.amount),
              amount: a.cost.value.amount,
            },
          ],
    ),
  )
  return { curves, dots, minDemand: qMin.toString(), maxDemand: qMax.toString(), zeroY: y('0') }
}
