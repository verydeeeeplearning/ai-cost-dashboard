import { InvalidInputError } from '@/domain/errors/domain-error'
import { calculatedCost, unknownCost, type CostValue } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { type EnterprisePeriod, type EnterpriseScope } from './context'
import { assertEnterpriseRevisionRef, type EnterpriseRevisionRef } from './revision'
import { cashEventsInPeriod, type CashEvent } from './contract-cash-schedule'
import {
  DISCOUNT_SUPPORT_V1,
  addRational,
  actual365FixedDays,
  decimalRational,
  discountInterval,
  multiplyRational,
  rational,
  roundRational12,
  type DiscountPolicy,
} from './discount-factor'

export interface InvestmentCashFlow extends CashEvent {
  readonly periodIndex?: number
}
export interface InvestmentCashFlowInput extends EnterpriseScope {
  readonly currency: string
  readonly reviewPeriod: EnterprisePeriod
  readonly baselineRevision: EnterpriseRevisionRef
  readonly cashBasis: 'nominal' | 'real'
  readonly rateBasis: 'nominal' | 'real'
  readonly operatingCostsIncluded: boolean
  readonly flows: readonly InvestmentCashFlow[]
  readonly policy: DiscountPolicy
}
export interface InvestmentCashFlowResult {
  readonly npv: CostValue
  readonly cashTotal: Money
  readonly cashBasis: 'nominal' | 'real'
  readonly paybackAt: string | null
  readonly flows: readonly InvestmentCashFlow[]
  readonly excludedFlows: readonly InvestmentCashFlow[]
}

/** 같은 시각의 모든 사건을 합친 뒤 회수를 검사합니다. 연말 현금을 월별로 보간하지 않습니다. */
function undiscountedPayback(
  flows: readonly InvestmentCashFlow[],
  currency: string,
): { total: Money; at: string | null } {
  const dates = new Map<number, { at: string; total: Money }>()
  for (const flow of flows) {
    const instant = Date.parse(flow.at),
      previous = dates.get(instant)
    dates.set(instant, {
      at: new Date(instant).toISOString(),
      total: (previous?.total ?? Money.zero(currency)).plus(flow.amount),
    })
  }
  let total = Money.zero(currency),
    at: string | null = null,
    hadDeficit = false
  for (const [, group] of [...dates.entries()].toSorted((a, b) => a[0] - b[0])) {
    total = total.plus(group.total)
    if (total.isNegative()) hadDeficit = true
    if (hadDeficit && !total.isNegative() && at === null) at = group.at
  }
  return { total, at }
}

/** 상·하한 합계를 마지막에 반올림합니다. 항목별 12자리 결과를 다시 합치지 않습니다. */
function npvOf(input: InvestmentCashFlowInput, flows: readonly InvestmentCashFlow[]): CostValue {
  const missing = (code: string, fields: readonly string[] = ['policy']) =>
    unknownCost(code, fields)
  if (flows.length === 0) {
    const policyCheck = discountInterval(input.policy, {
      periodIndex: 0,
      at:
        input.policy.kind === 'dated_effective_annual'
          ? `${input.policy.originDate}T00:00:00Z`
          : input.reviewPeriod.start,
    })
    return policyCheck.status === 'unknown'
      ? missing(policyCheck.reasonCode)
      : calculatedCost(Money.zero(input.currency))
  }
  const limit = Decimal.parse(DISCOUNT_SUPPORT_V1.maxAbsoluteAmount)
  const maxDates = new Set<number>()
  let lower = rational(0n),
    upper = rational(0n)
  const groups = new Map<string, { flow: InvestmentCashFlow; amount: Money }>()
  for (const flow of flows) {
    if (
      flow.amount.amount.compare(limit) > 0 ||
      flow.amount.amount.compare(limit.times(Decimal.fromInteger(-1))) < 0
    )
      return missing('DISCOUNT_SUPPORT_LIMIT', ['flows.amount'])
    const days =
      input.policy.kind === 'dated_effective_annual'
        ? actual365FixedDays(input.policy.originDate, flow.at)
        : null
    if (days !== null) maxDates.add(days)
    if (maxDates.size > DISCOUNT_SUPPORT_V1.maxDistinctDatedDays)
      return missing('DISCOUNT_SUPPORT_LIMIT', ['flows.at'])
    const key =
      input.policy.kind === 'periodic_discrete'
        ? `period:${flow.periodIndex}`
        : `day:${days}:${days === null ? flow.at : ''}`
    const previous = groups.get(key)
    groups.set(key, {
      flow,
      amount: (previous?.amount ?? Money.zero(input.currency)).plus(flow.amount),
    })
  }
  // 같은 할인 시점의 증분 현금을 먼저 정확히 합쳐 상쇄 항목의 구간 오차를 확대하지 않습니다.
  for (const { flow, amount: groupAmount } of groups.values()) {
    const factor = discountInterval(input.policy, flow)
    if (factor.status === 'unknown') return missing(factor.reasonCode)
    const amount = decimalRational(groupAmount.amount)
    const bounds = groupAmount.isNegative()
      ? { lower: factor.interval.upper, upper: factor.interval.lower }
      : factor.interval
    lower = addRational(lower, multiplyRational(amount, bounds.lower))
    upper = addRational(upper, multiplyRational(amount, bounds.upper))
  }
  const roundedLower = roundRational12(lower),
    roundedUpper = roundRational12(upper)
  if (!roundedLower.equals(roundedUpper)) return missing('DISCOUNT_PRECISION_FAILED')
  return calculatedCost(Money.of(roundedLower, input.currency))
}

export function evaluateInvestmentCashFlow(
  input: InvestmentCashFlowInput,
): InvestmentCashFlowResult {
  assertEnterpriseRevisionRef(input.baselineRevision)
  if (!['nominal', 'real'].includes(input.cashBasis) || input.cashBasis !== input.rateBasis)
    throw new InvalidInputError('rateBasis', '현금과 할인율의 명목·실질 기준이 같아야 한다.')
  if (typeof input.operatingCostsIncluded !== 'boolean')
    throw new InvalidInputError(
      'operatingCostsIncluded',
      '순현금의 운영비 포함 여부를 선언해야 한다.',
    )
  const selected = cashEventsInPeriod(
    input,
    input.reviewPeriod,
    input.currency,
    input.flows,
  ) as readonly InvestmentCashFlow[]
  const selectedIds = new Set(selected.map((flow) => flow.id))
  const nominal = undiscountedPayback(selected, input.currency)
  return {
    npv: input.operatingCostsIncluded
      ? npvOf(input, selected)
      : unknownCost('OPERATING_CASH_SCOPE_UNCONFIRMED', ['operatingCostsIncluded']),
    cashTotal: nominal.total,
    cashBasis: input.cashBasis,
    paybackAt: nominal.at,
    flows: selected,
    excludedFlows: input.flows.filter((flow) => !selectedIds.has(flow.id)),
  }
}
