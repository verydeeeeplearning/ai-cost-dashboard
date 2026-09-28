import type {
  CalculationRun,
  ComparisonBasis,
} from '@/domain/platform/calculations/calculation-run'
import { compareWithBudget } from '@/domain/services/budget-comparison'
import type { RatioValue } from '@/domain/services/baseline-comparison'
import { calculatedCost, type CostValue } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import type { BaselineSnapshot } from './baseline-snapshot'

type RunState = Pick<CalculationRun, 'status' | 'completeness'>
export interface BaselineComparisonInput extends RunState {
  readonly snapshot: BaselineSnapshot
  readonly basis: ComparisonBasis | null
}
export interface ForecastInput extends RunState {
  readonly basis: ComparisonBasis | null
  readonly engineVersion: string
  readonly catalogReleaseId: string
  readonly periods: readonly { readonly periodId: string; readonly amount: string | null }[]
  readonly cumulative: string | null
}
export type ForecastChangeKind =
  'no_change' | 'assumption_change' | 'price_refresh' | 'engine_change' | 'mixed_change'
export interface ComparisonIssue {
  readonly code: string
  readonly details: Readonly<Record<string, unknown>>
}
interface AmountComparison {
  readonly baseline: string
  readonly forecast: CostValue
  readonly difference: CostValue
  readonly changeRate: RatioValue
}
interface ComparisonBase {
  readonly kind: ForecastChangeKind
  readonly issues: readonly ComparisonIssue[]
  readonly notes: readonly ComparisonIssue[]
}
export type ForecastComparisonResult = ComparisonBase &
  (
    | { readonly comparable: false }
    | {
        readonly comparable: true
        readonly currency: string
        readonly periods: readonly (AmountComparison & {
          readonly periodId: string
          readonly label: string
        })[]
        readonly cumulative: AmountComparison
      }
  )

export function forecastChangeKind(
  baseline: BaselineComparisonInput,
  forecast: ForecastInput,
): ForecastChangeKind {
  const changes = [
    baseline.basis !== null &&
      forecast.basis !== null &&
      baseline.basis.assumptionHash !== forecast.basis.assumptionHash,
    baseline.snapshot.catalogReleaseId !== forecast.catalogReleaseId,
    baseline.snapshot.engineVersion !== forecast.engineVersion,
  ]
  if (changes.filter(Boolean).length > 1) return 'mixed_change'
  if (changes[0]) return 'assumption_change'
  if (changes[1]) return 'price_refresh'
  return changes[2] ? 'engine_change' : 'no_change'
}

function sameHorizon(left: ComparisonBasis, right: ComparisonBasis): boolean {
  return (
    left.periods.length === right.periods.length &&
    left.periods.every(
      (period, index) =>
        period.periodId === right.periods[index]?.periodId &&
        period.months === right.periods[index]?.months,
    )
  )
}
function sameScope(left: ComparisonBasis, right: ComparisonBasis): boolean {
  const ids = [...new Set(left.workloadIds)].sort(),
    other = [...new Set(right.workloadIds)].sort()
  return (
    left.workloadSetId === right.workloadSetId &&
    ids.length === other.length &&
    ids.every((id, index) => id === other[index])
  )
}
function scopeNotes(left: ComparisonBasis, right: ComparisonBasis): readonly ComparisonIssue[] {
  const changes = [...new Set([...left.workloadIds, ...right.workloadIds])].flatMap(
    (workloadId) => {
      const before = left.costScope[workloadId] ?? {},
        after = right.costScope[workloadId] ?? {}
      const components = [...new Set([...Object.keys(before), ...Object.keys(after)])]
        .sort()
        .filter((key) => before[key] !== after[key])
      return components.length
        ? [
            {
              workloadId,
              baselineOptionId: left.selection[workloadId],
              forecastOptionId: right.selection[workloadId],
              components,
            },
          ]
        : []
    },
  )
  return changes.length || left.pricingCondition !== right.pricingCondition
    ? [
        {
          code: 'COST_SCOPE_CHANGED',
          details: {
            changes,
            pricingCondition: { baseline: left.pricingCondition, forecast: right.pricingCondition },
          },
        },
      ]
    : []
}
function amounts(approved: string, projected: string, currency: string): AmountComparison {
  const forecast = calculatedCost(Money.of(Decimal.parse(projected), currency))
  const comparison = compareWithBudget(forecast, Money.of(Decimal.parse(approved), currency))
  return {
    baseline: approved,
    forecast,
    difference: comparison.variance,
    changeRate: comparison.varianceRate,
  }
}

/** 차단 조건을 먼저 확인하고, 산정 금액은 2A 예산 비교와 같은 10진 연산으로 비교한다. */
export function compareForecast(
  baseline: BaselineComparisonInput,
  forecast: ForecastInput,
): ForecastComparisonResult {
  const kind = forecastChangeKind(baseline, forecast),
    issues: ComparisonIssue[] = []
  const left = baseline.basis,
    right = forecast.basis
  if (
    baseline.status !== 'completed' ||
    baseline.completeness !== 'complete' ||
    forecast.status !== 'completed' ||
    forecast.completeness !== 'complete' ||
    !left ||
    !right ||
    forecast.cumulative === null ||
    forecast.periods.some((period) => period.amount === null)
  )
    issues.push({ code: 'INCOMPLETE_RESULT', details: {} })
  if (left && right) {
    if (
      left.calculationCurrency !== right.calculationCurrency ||
      baseline.snapshot.calculationCurrency !== left.calculationCurrency
    )
      issues.push({
        code: 'CURRENCY_MISMATCH',
        details: {
          baseline: baseline.snapshot.calculationCurrency,
          forecast: right.calculationCurrency,
        },
      })
    if (
      !sameHorizon(left, right) ||
      baseline.snapshot.periods.length !== forecast.periods.length ||
      baseline.snapshot.periods.some(
        (period, index) => period.periodId !== forecast.periods[index]?.periodId,
      )
    )
      issues.push({ code: 'HORIZON_MISMATCH', details: {} })
    if (!sameScope(left, right)) issues.push({ code: 'WORKLOAD_SCOPE_MISMATCH', details: {} })
  }
  if (issues.length || !left || !right || forecast.cumulative === null)
    return { comparable: false, kind, issues, notes: [] }
  const currency = baseline.snapshot.calculationCurrency
  return {
    comparable: true,
    kind,
    issues: [],
    notes: scopeNotes(left, right),
    currency,
    periods: baseline.snapshot.periods.map((period, index) => ({
      periodId: period.periodId,
      label: period.label,
      ...amounts(period.amount, forecast.periods[index]!.amount!, currency),
    })),
    cumulative: amounts(baseline.snapshot.cumulative, forecast.cumulative, currency),
  }
}
