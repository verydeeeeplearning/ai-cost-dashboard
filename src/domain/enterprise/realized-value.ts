import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import { parseEnterpriseDecimal } from './context'
import { assertEnterpriseRevision, type EnterpriseRevision } from './revision'
import {
  assertActualBasis,
  sameActualBasis,
  type ActualCostBasis,
  type ScopedCost,
} from './actuals-comparison'
export type ValueState =
  'draft' | 'evidence_attached' | 'reviewed' | 'finance_confirmed' | 'rejected'
export interface ValueClaimRevision extends EnterpriseRevision, ActualCostBasis {
  readonly kind:
    'cash_saving' | 'revenue' | 'contribution_margin' | 'capital_released' | 'potential_labor'
  readonly amount: string
  readonly effectKey: string
  readonly duplicateResolution: 'unresolved' | 'representative' | 'excluded'
  readonly state: ValueState
  readonly evidenceRevisionIds: readonly string[]
  readonly adjustments: readonly {
    readonly lineId: string
    readonly economicEventId: string
    readonly amount: string
  }[]
  readonly syntheticDependency: boolean
}
export function assertValueClaim(value: ValueClaimRevision): void {
  assertEnterpriseRevision(value)
  assertActualBasis(value)
  if (parseEnterpriseDecimal(value.amount).isNegative() || !value.effectKey.trim())
    throw new InvalidInputError('amount', '가치 주장에는 음수가 아닌 금액과 효과 ID가 필요합니다.')
  if (
    value.state === 'finance_confirmed' &&
    (value.syntheticDependency ||
      value.dataMode === 'demo' ||
      value.evidenceRevisionIds.length === 0 ||
      value.kind === 'potential_labor')
  )
    throw new InvalidInputError('state', '합성·잠재 가치를 실현 현금으로 확정할 수 없습니다.')
}
export function reviewValueClaim(
  value: ValueClaimRevision,
  next: ValueState,
  evidenceRevisionIds: readonly string[],
): ValueClaimRevision {
  const allowed: Record<ValueState, readonly ValueState[]> = {
    draft: ['evidence_attached', 'rejected'],
    evidence_attached: ['reviewed', 'rejected'],
    reviewed: ['finance_confirmed', 'rejected'],
    finance_confirmed: ['rejected'],
    rejected: [],
  }
  if (!allowed[value.state].includes(next))
    throw new InvalidInputError('state', '가치 검토의 상태 전이가 올바르지 않습니다.')
  const revised = { ...value, state: next, evidenceRevisionIds }
  assertValueClaim(revised)
  return revised
}
export function reconcileValueClaims(
  claims: readonly ValueClaimRevision[],
  cost: ScopedCost & {
    readonly lines: readonly (ActualCostBasis & {
      readonly lineId: string
      readonly economicEventId: string
      readonly amount: string
    })[]
  },
) {
  assertActualBasis(cost)
  const unknown = (reasonCode: string) => ({ status: 'unknown' as const, reasonCode })
  if (!cost.complete) return unknown('COST_INCOMPLETE')
  const groups = new Map<string, ValueClaimRevision[]>()
  for (const c of claims) {
    assertValueClaim(c)
    if (!sameActualBasis(c, cost)) return unknown('COMPARISON_SCOPE_MISMATCH')
    if (c.state === 'rejected') continue
    groups.set(c.effectKey, [...(groups.get(c.effectKey) ?? []), c])
  }
  if (groups.size === 0) return unknown('VALUE_MISSING')
  const selected: ValueClaimRevision[] = []
  for (const group of groups.values()) {
    const representatives = group.filter((c) => c.duplicateResolution === 'representative')
    if (representatives.length !== 1 || group.some((c) => c.duplicateResolution === 'unresolved'))
      return unknown('DUPLICATE_REVIEW_REQUIRED')
    selected.push(representatives[0]!)
  }
  if (new Set(selected.map((c) => c.kind)).size > 1) return unknown('INCOMPATIBLE_VALUE_KINDS')
  let gross = Decimal.ZERO,
    addBack = Decimal.ZERO
  const used = new Map<string, Decimal>()
  for (const c of selected) {
    gross = gross.plus(parseEnterpriseDecimal(c.amount))
    for (const a of c.adjustments) {
      const matches = cost.lines.filter(
        (l) => l.lineId === a.lineId && l.economicEventId === a.economicEventId,
      )
      const line = matches[0]
      const amount = parseEnterpriseDecimal(a.amount)
      if (matches.length !== 1 || !line || !sameActualBasis(c, line) || amount.isNegative())
        throw new InvalidInputError('adjustments', '조정은 같은 원장·사건·기간에 대응해야 합니다.')
      const cumulative = (used.get(line.lineId) ?? Decimal.ZERO).plus(amount)
      if (cumulative.compare(parseEnterpriseDecimal(line.amount)) > 0)
        throw new InvalidInputError(
          'adjustments',
          '동일 원장 금액보다 큰 중복 차감을 되돌릴 수 없습니다.',
        )
      used.set(line.lineId, cumulative)
      addBack = addBack.plus(amount)
    }
  }
  return {
    status: 'calculated' as const,
    grossBenefit: gross.toString(),
    addBack: addBack.toString(),
    netBenefit: gross.minus(parseEnterpriseDecimal(cost.amount)).plus(addBack).toString(),
    currency: cost.currency,
    basis:
      selected.length > 0 &&
      selected.every((c) => c.state === 'finance_confirmed' && !c.syntheticDependency)
        ? ('finance_confirmed' as const)
        : ('assumed' as const),
  }
}
export function roiOf(netBenefit: string, investment: string | null) {
  if (investment === null)
    return { status: 'unknown' as const, reasonCode: 'INVESTMENT_UNKNOWN', netBenefit }
  const d = parseEnterpriseDecimal(investment)
  if (!d.isPositive())
    return { status: 'not_applicable' as const, reasonCode: 'NON_POSITIVE_INVESTMENT', netBenefit }
  return {
    status: 'calculated' as const,
    ratio: parseEnterpriseDecimal(netBenefit).dividedBy(d).toString(),
    netBenefit,
  }
}
