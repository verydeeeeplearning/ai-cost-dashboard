import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  type EnterpriseEvidenceRef,
  type EnterprisePeriod,
  assertEnterpriseEvidenceRef,
} from './context'
import { assertCapitalPlan, type CapitalPlan } from './capital-plan'
import {
  assertCashEvents,
  cashTotalInPeriod,
  expenseToSignedCash,
  type CashEvent,
} from './contract-cash-schedule'

export interface QuotedCapitalSale {
  readonly event: CashEvent
  readonly quotationEvidence: readonly EnterpriseEvidenceRef[]
}

/** 잔존 가치 가정만으로 매각 현금을 만들지 않습니다. 매각 시점·금액은 별도 견적 사건으로 받습니다. */
export function capitalCashSchedule(
  plan: CapitalPlan,
  period: EnterprisePeriod,
  servicePayments: readonly CashEvent[],
  quotedSale: QuotedCapitalSale | null = null,
) {
  assertCapitalPlan(plan)
  const currency =
    plan.kind === 'purchase' ? plan.purchasePrice.currency : plan.monthlyRent.currency
  const events: CashEvent[] = [...servicePayments]
  for (const event of events) {
    if (
      event.kind !== 'payment' ||
      event.originRevision.revisionId.toLowerCase() !== plan.revision.revisionId.toLowerCase() ||
      event.originRevision.entityId.toLowerCase() !== plan.revision.entityId.toLowerCase()
    )
      throw new InvalidInputError(
        'servicePayments',
        '운영·임대 지급은 같은 자본 계획 개정의 지급 사건이어야 한다.',
      )
  }
  if (plan.kind === 'purchase')
    events.push({
      organizationId: plan.organizationId,
      dataMode: plan.dataMode,
      id: `${plan.revision.revisionId}:purchase`,
      at: plan.startsAt,
      amount: expenseToSignedCash(plan.purchasePrice),
      kind: 'payment',
      paymentStatus: 'due',
      confidence: plan.confidence,
      originRevision: plan.revision,
      evidence: plan.evidence,
    })
  if (quotedSale !== null) {
    if (
      plan.kind !== 'purchase' ||
      quotedSale.event.kind !== 'sale' ||
      quotedSale.quotationEvidence.length === 0 ||
      Date.parse(quotedSale.event.at) < Date.parse(plan.startsAt) ||
      quotedSale.event.originRevision.revisionId.toLowerCase() !==
        plan.revision.revisionId.toLowerCase() ||
      quotedSale.event.originRevision.entityId.toLowerCase() !==
        plan.revision.entityId.toLowerCase()
    )
      throw new InvalidInputError(
        'sale',
        '매각은 구매 이후의 같은 계획 개정과 별도 견적을 연결해야 한다.',
      )
    for (const ref of quotedSale.quotationEvidence) assertEnterpriseEvidenceRef(ref, plan)
    events.push(quotedSale.event)
  }
  assertCashEvents(plan, currency, events)
  const cash = cashTotalInPeriod(plan, period, currency, events)
  return { cash, outflow: cash.times(Decimal.fromInteger(-1)), events }
}
