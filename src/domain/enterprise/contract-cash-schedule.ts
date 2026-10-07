import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import {
  assertEnterpriseEvidenceRef,
  assertEnterprisePeriod,
  assertEnterpriseTimestamp,
  assertEnterpriseScope,
  assertSameEnterpriseScope,
  type EnterpriseScope,
  type EnterprisePeriod,
  type EnterpriseEvidenceRef,
} from './context'
import { assertEnterpriseRevisionRef, type EnterpriseRevisionRef } from './revision'

export const MAX_ENTERPRISE_CASH_EVENTS = 10000

/** 투자 증분 현금과 같은 부호입니다. 유입은 양수, 유출은 음수입니다. */
export interface CashEvent extends EnterpriseScope {
  readonly id: string
  readonly at: string
  readonly amount: Money
  readonly kind: 'payment' | 'refund' | 'sale' | 'operating_net'
  readonly paymentStatus: 'paid' | 'due'
  readonly confidence: 'hypothesis' | 'confirmed'
  readonly originRevision: EnterpriseRevisionRef
  readonly evidence: readonly EnterpriseEvidenceRef[]
}

/** 청구·비용 명세의 양수 지출을 현금 일정의 음수 유출로 명시적으로 옮깁니다. */
export function expenseToSignedCash(expense: Money): Money {
  if (expense.isNegative())
    throw new InvalidInputError('expense', '지출 명세 금액은 0 이상이어야 한다.')
  return expense.times(Decimal.fromInteger(-1))
}

export function assertCashEvents(
  scope: EnterpriseScope,
  currency: string,
  events: readonly CashEvent[],
): void {
  assertEnterpriseScope(scope)
  Money.zero(currency)
  if (events.length > MAX_ENTERPRISE_CASH_EVENTS)
    throw new InvalidInputError('events', '현금 사건은 10000개 이하여야 한다.')
  const ids = new Set<string>()
  for (const event of events) {
    assertSameEnterpriseScope(scope, event)
    if (!event.id || event.id.length > 200 || ids.has(event.id))
      throw new InvalidInputError('event.id', '현금 사건 ID가 없거나 중복되었다.')
    ids.add(event.id)
    assertEnterpriseTimestamp(event.at, 'event.at')
    assertEnterpriseRevisionRef(event.originRevision)
    Money.zero(currency).plus(event.amount)
    if (
      !['payment', 'refund', 'sale', 'operating_net'].includes(event.kind) ||
      !['paid', 'due'].includes(event.paymentStatus) ||
      !['hypothesis', 'confirmed'].includes(event.confidence)
    ) {
      throw new InvalidInputError('event', '현금 사건의 종류·지급 상태·근거 수준을 확인해야 한다.')
    }
    if (
      (event.kind === 'payment' && event.amount.amount.isPositive()) ||
      ((event.kind === 'refund' || event.kind === 'sale') && event.amount.isNegative())
    )
      throw new InvalidInputError(
        'amount',
        '지급은 음수 유출이고 환급·매각은 양수 유입이어야 한다.',
      )
    if (event.evidence.length === 0)
      throw new InvalidInputError('evidence', '현금 사건은 고정 근거가 필요하다.')
    for (const ref of event.evidence) assertEnterpriseEvidenceRef(ref, scope)
  }
}

export function cashEventsInPeriod(
  scope: EnterpriseScope,
  period: EnterprisePeriod,
  currency: string,
  events: readonly CashEvent[],
): readonly CashEvent[] {
  assertEnterprisePeriod(period)
  assertCashEvents(scope, currency, events)
  const start = Date.parse(period.start),
    end = Date.parse(period.end)
  return events
    .filter((event) => Date.parse(event.at) >= start && Date.parse(event.at) < end)
    .toSorted(
      (a, b) => Date.parse(a.at) - Date.parse(b.at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    )
}

export function cashTotalInPeriod(
  scope: EnterpriseScope,
  period: EnterprisePeriod,
  currency: string,
  events: readonly CashEvent[],
): Money {
  return cashEventsInPeriod(scope, period, currency, events).reduce(
    (sum, event) => sum.plus(event.amount),
    Money.zero(currency),
  )
}

/** 지급 일정에 이미 포함된 잔여 의무를 별도 약정 합계로 다시 더하지 않습니다. */
export function compareContractCashSchedules(
  scope: EnterpriseScope,
  period: EnterprisePeriod,
  currency: string,
  keep: readonly CashEvent[],
  change: readonly CashEvent[],
) {
  const keepCash = cashTotalInPeriod(scope, period, currency, keep)
  const switchCash = cashTotalInPeriod(scope, period, currency, change)
  const keepOutflow = keepCash.times(Decimal.fromInteger(-1))
  const switchOutflow = switchCash.times(Decimal.fromInteger(-1))
  return {
    keepCash,
    switchCash,
    keepOutflow,
    switchOutflow,
    incrementalOutflow: switchOutflow.minus(keepOutflow),
  }
}

/** 미지급 의무와 앞으로 지급할 일정을 구분합니다. 지급일이 지났어도 미지급 의무는 남습니다. */
export function remainingContractObligations(
  scope: EnterpriseScope,
  currency: string,
  events: readonly CashEvent[],
  asOf: string,
) {
  assertEnterpriseTimestamp(asOf, 'asOf')
  assertCashEvents(scope, currency, events)
  let confirmed = Money.zero(currency),
    hypothetical = Money.zero(currency),
    futureConfirmed = Money.zero(currency),
    futureHypothetical = Money.zero(currency)
  for (const event of events) {
    if (event.kind !== 'payment' || event.paymentStatus !== 'due') continue
    const expense = event.amount.times(Decimal.fromInteger(-1))
    if (event.confidence === 'confirmed') {
      confirmed = confirmed.plus(expense)
      if (Date.parse(event.at) >= Date.parse(asOf)) futureConfirmed = futureConfirmed.plus(expense)
    } else {
      hypothetical = hypothetical.plus(expense)
      if (Date.parse(event.at) >= Date.parse(asOf))
        futureHypothetical = futureHypothetical.plus(expense)
    }
  }
  return { confirmed, hypothetical, futureConfirmed, futureHypothetical }
}
