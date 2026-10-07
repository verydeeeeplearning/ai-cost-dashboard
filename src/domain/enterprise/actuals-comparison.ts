import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  assertEnterpriseMoney,
  assertEnterprisePeriod,
  assertEnterpriseScope,
  assertEnterpriseUuid,
  parseEnterpriseDecimal,
  type EnterprisePeriod,
  type EnterpriseRecognitionBasis,
  type EnterpriseScope,
} from './context'
export interface ActualCostBasis extends EnterpriseScope {
  readonly serviceId: string
  readonly period: EnterprisePeriod
  readonly currency: string
  readonly recognitionBasis: EnterpriseRecognitionBasis
  readonly scopeKey: string
}
export interface ScopedCost extends ActualCostBasis {
  readonly amount: string
  readonly complete: boolean
}
export interface ActualCostObservation extends ScopedCost {
  readonly economicEventId: string
  readonly representation: 'reported_cost' | 'invoiced_cost' | 'usage_estimate'
}
export function sameActualBasis(a: ActualCostBasis, b: ActualCostBasis): boolean {
  return (
    a.organizationId.toLowerCase() === b.organizationId.toLowerCase() &&
    a.dataMode === b.dataMode &&
    a.serviceId.toLowerCase() === b.serviceId.toLowerCase() &&
    a.currency === b.currency &&
    a.recognitionBasis === b.recognitionBasis &&
    a.scopeKey === b.scopeKey &&
    a.period.timeZone === b.period.timeZone &&
    Date.parse(a.period.start) === Date.parse(b.period.start) &&
    Date.parse(a.period.end) === Date.parse(b.period.end)
  )
}
export function assertActualBasis(a: ActualCostBasis): void {
  assertEnterpriseScope(a)
  assertEnterpriseUuid(a.serviceId)
  assertEnterprisePeriod(a.period)
  assertEnterpriseMoney({ amount: '0', currency: a.currency, recognitionBasis: a.recognitionBasis })
  if (!a.scopeKey.trim()) throw new InvalidInputError('scopeKey', '명시적 비용 범위가 필요합니다.')
}
export function compareActualCost(plan: ScopedCost, actuals: readonly ActualCostObservation[]) {
  assertActualBasis(plan)
  const planned = parseEnterpriseDecimal(plan.amount)
  const unknown = (reasonCode: string) => ({
    status: 'unknown' as const,
    reasonCode,
    wholeTca: false,
  })
  if (!plan.complete || actuals.length === 0) return unknown('INCOMPLETE_SCOPE')
  if (new Set(actuals.map((row) => row.representation)).size > 1)
    return unknown('MIXED_COST_REPRESENTATIONS')
  const events = new Set<string>()
  let actual = Decimal.ZERO
  for (const row of actuals) {
    assertActualBasis(row)
    if (!row.complete || !sameActualBasis(plan, row)) return unknown('COMPARISON_SCOPE_MISMATCH')
    if (events.has(row.economicEventId)) return unknown('DUPLICATE_EVENT_REPRESENTATION')
    events.add(row.economicEventId)
    actual = actual.plus(parseEnterpriseDecimal(row.amount))
  }
  return {
    status: 'calculated' as const,
    planned: planned.toString(),
    actual: actual.toString(),
    delta: actual.minus(planned).toString(),
    scopeKey: plan.scopeKey,
    currency: plan.currency,
    wholeTca: plan.scopeKey === 'tca',
  }
}
export function decomposeVariance(
  total: string,
  factors: readonly {
    readonly key: string
    readonly amount: string | null
    readonly valid: boolean
  }[],
) {
  const keys = new Set<string>()
  let known = Decimal.ZERO
  const unknownFactors: string[] = []
  for (const f of factors) {
    if (keys.has(f.key)) throw new InvalidInputError('key', '차이 요인 ID를 중복할 수 없습니다.')
    keys.add(f.key)
    if (!f.valid || f.amount === null) unknownFactors.push(f.key)
    else known = known.plus(parseEnterpriseDecimal(f.amount))
  }
  return {
    knownContribution: known.toString(),
    residual: parseEnterpriseDecimal(total).minus(known).toString(),
    unknownFactors,
    residualMeaning: 'unattributed' as const,
  }
}
export function laborTimeChange(
  baseline: string,
  alternative: string,
  unit: 'person_minute' | 'person_hour',
  hourlyRate: string | null,
) {
  const a = parseEnterpriseDecimal(baseline),
    b = parseEnterpriseDecimal(alternative)
  if (a.isNegative() || b.isNegative())
    throw new InvalidInputError('quantity', '공수는 음수가 될 수 없습니다.')
  const saved = a.minus(b)
  return {
    saved: saved.toString(),
    unit,
    estimatedValue:
      hourlyRate === null
        ? null
        : saved
            .times(parseEnterpriseDecimal(hourlyRate))
            .dividedBy(Decimal.fromInteger(unit === 'person_minute' ? 60 : 1))
            .toString(),
    cashSaving: null,
    basis: 'estimated' as const,
  }
}
