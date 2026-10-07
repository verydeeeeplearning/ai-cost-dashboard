import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import {
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  type EnterpriseScope,
  type EnterprisePeriod,
} from './context'
import { sameEnterprisePeriod } from './alternative'
import { assertCashEvents, cashTotalInPeriod, type CashEvent } from './contract-cash-schedule'
import {
  assertPortfolioAuthorization,
  type PortfolioAuthorizationRecord,
} from './portfolio-authorization'

export interface FixedProjectBaselineRef extends EnterpriseScope {
  readonly id: string
  readonly projectId: string
  readonly status: 'approved' | 'superseded' | 'withdrawn'
  readonly amount: Money
  readonly period: EnterprisePeriod
  readonly budgetBasis: 'cash' | 'period_cost' | 'commitment'
}
export interface BudgetCommitmentLink extends EnterpriseScope {
  readonly id: string
  readonly allocationId: string
  readonly authorizationId: string
  readonly portfolioRevisionId: string
  readonly amount: Money
  readonly period: EnterprisePeriod
  readonly budgetBasis: 'cash' | 'period_cost' | 'commitment'
  readonly status: 'reserved' | 'linked' | 'released' | 'superseded'
  readonly baseline: FixedProjectBaselineRef | null
  readonly supersedesLinkId: string | null
}
export interface AllocationCashPayment {
  readonly allocationId: string
  readonly event: CashEvent
}

export function assertBudgetCommitmentLink(
  authorization: PortfolioAuthorizationRecord,
  link: BudgetCommitmentLink,
): void {
  assertSameEnterpriseScope(authorization, link)
  for (const field of ['id', 'allocationId', 'authorizationId', 'portfolioRevisionId'] as const)
    assertEnterpriseUuid(link[field], field)
  if (
    link.authorizationId !== authorization.id ||
    link.portfolioRevisionId !== authorization.portfolioRevisionId ||
    link.amount.currency !== authorization.limit.currency ||
    link.amount.isNegative() ||
    link.budgetBasis !== authorization.budgetBasis ||
    !sameEnterprisePeriod(link.period, authorization.period) ||
    !['reserved', 'linked', 'released', 'superseded'].includes(link.status)
  )
    throw new InvalidInputError('link', '배정은 같은 현재 승인·기간·통화·예산 기준이어야 한다.')
  if (link.supersedesLinkId !== null) {
    assertEnterpriseUuid(link.supersedesLinkId, 'supersedesLinkId')
    if (link.supersedesLinkId === link.id)
      throw new InvalidInputError('supersedesLinkId', '링크는 자기 자신을 대체할 수 없다.')
  }
  if (link.status === 'linked' && link.baseline === null)
    throw new InvalidInputError('baseline', '연결 상태는 고정 프로젝트 예산을 참조해야 한다.')
  if (link.status === 'reserved' && link.baseline !== null)
    throw new InvalidInputError('baseline', '예약은 프로젝트 예산 승인을 만들지 않는다.')
  if (link.baseline !== null) {
    assertSameEnterpriseScope(link, link.baseline)
    assertEnterpriseUuid(link.baseline.id, 'baseline.id')
    assertEnterpriseUuid(link.baseline.projectId, 'projectId')
    if (
      !sameEnterprisePeriod(link.period, link.baseline.period) ||
      link.budgetBasis !== link.baseline.budgetBasis ||
      !link.amount.equals(link.baseline.amount) ||
      (link.status === 'linked' && link.baseline.status !== 'approved')
    )
      throw new InvalidInputError('baseline', '연결은 같은 금액·기간·기준의 승인 예산이어야 한다.')
  }
}

export function summarizeBudgetCommitments(
  authorization: PortfolioAuthorizationRecord,
  links: readonly BudgetCommitmentLink[],
  payments: readonly AllocationCashPayment[],
) {
  assertPortfolioAuthorization(authorization, authorization)
  const active = new Set<string>(),
    ids = new Set<string>(),
    allocationIds = new Set<string>()
  const linkedBaselines = new Set<string>()
  let limitUsed = Money.zero(authorization.limit.currency)
  for (const link of links) {
    assertBudgetCommitmentLink(authorization, link)
    if (ids.has(link.id))
      throw new InvalidInputError('links', '같은 배정 링크를 두 번 집계할 수 없다.')
    ids.add(link.id)
    allocationIds.add(link.allocationId)
    if (link.status === 'reserved' || link.status === 'linked') {
      if (active.has(link.allocationId))
        throw new InvalidInputError('allocationId', '같은 배정의 현재 링크는 하나여야 한다.')
      active.add(link.allocationId)
      if (link.status === 'linked') {
        const baselineId = link.baseline!.id.toLowerCase()
        if (linkedBaselines.has(baselineId))
          throw new InvalidInputError(
            'baseline',
            '같은 승인 예산을 여러 현재 배정에 중복 연결할 수 없다.',
          )
        linkedBaselines.add(baselineId)
      }
      limitUsed = limitUsed.plus(link.amount)
    }
  }
  if (limitUsed.compare(authorization.limit) > 0)
    throw new InvalidInputError('limitUsed', '승인 한도를 초과하는 배정을 확정할 수 없다.')
  for (const payment of payments)
    if (!allocationIds.has(payment.allocationId) || payment.event.paymentStatus !== 'paid')
      throw new InvalidInputError('payment', '지급은 알려진 배정의 별도 지급 완료 사건이어야 한다.')
  assertCashEvents(
    authorization,
    authorization.limit.currency,
    payments.map((payment) => payment.event),
  )
  const paidCash = cashTotalInPeriod(
    authorization,
    authorization.period,
    authorization.limit.currency,
    payments.map((payment) => payment.event),
  )
  return {
    limit: authorization.limit,
    limitUsed,
    cashPaid: paidCash.times(Decimal.fromInteger(-1)),
    remaining: authorization.limit.minus(limitUsed),
  }
}

/** 순수 전환입니다. DB는 현재 승인·배정 링크를 잠그고 기대 ID와 CAS를 함께 검증해야 합니다. */
export function linkReservedBudget(
  authorization: PortfolioAuthorizationRecord,
  current: BudgetCommitmentLink,
  nextId: string,
  baseline: FixedProjectBaselineRef,
) {
  assertBudgetCommitmentLink(authorization, current)
  if (current.status !== 'reserved')
    throw new InvalidInputError('status', '예약 상태만 고정 프로젝트 예산으로 연결할 수 있다.')
  const next: BudgetCommitmentLink = {
    ...current,
    id: nextId,
    status: 'linked',
    baseline,
    supersedesLinkId: current.id,
  }
  assertBudgetCommitmentLink(authorization, next)
  return { superseded: { ...current, status: 'superseded' as const }, next }
}

/** 일부 연결은 새 allocation으로 명시적으로 나누며 기존 금액을 보존합니다. */
export function splitReservedBudget(
  authorization: PortfolioAuthorizationRecord,
  current: BudgetCommitmentLink,
  parts: readonly {
    readonly id: string
    readonly allocationId: string
    readonly amount: Money
    readonly baseline: FixedProjectBaselineRef | null
  }[],
) {
  assertBudgetCommitmentLink(authorization, current)
  if (current.status !== 'reserved' || parts.length < 2)
    throw new InvalidInputError('parts', '예약 배정만 둘 이상으로 명시적으로 나눌 수 있다.')
  const allocationIds = new Set<string>(),
    linkIds = new Set<string>()
  const next = parts.map((part) => {
    if (
      part.allocationId.toLowerCase() === current.allocationId.toLowerCase() ||
      allocationIds.has(part.allocationId.toLowerCase()) ||
      linkIds.has(part.id.toLowerCase()) ||
      !part.amount.amount.isPositive()
    )
      throw new InvalidInputError('parts', '분할 배정은 새 고유 ID와 양수 금액이어야 한다.')
    allocationIds.add(part.allocationId.toLowerCase())
    linkIds.add(part.id.toLowerCase())
    const link: BudgetCommitmentLink = {
      ...current,
      ...part,
      status: part.baseline === null ? 'reserved' : 'linked',
      supersedesLinkId: current.id,
    }
    assertBudgetCommitmentLink(authorization, link)
    return link
  })
  if (
    !next
      .reduce((total, link) => total.plus(link.amount), Money.zero(current.amount.currency))
      .equals(current.amount)
  )
    throw new InvalidInputError('parts', '분할 금액 합계는 기존 예약 금액과 같아야 한다.')
  return { superseded: { ...current, status: 'superseded' as const }, next }
}
