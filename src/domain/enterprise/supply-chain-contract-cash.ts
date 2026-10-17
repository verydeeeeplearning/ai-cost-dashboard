import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  calculatedCost,
  sumCosts,
  unknownCost,
  type CostValue,
} from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import {
  evaluateContractTransitionTimeline,
  type ContractTransitionTimelineInput,
} from './contract-transition-timeline'
import {
  recognizeContractPrepayment,
  type PrepaymentRecognitionInput,
} from './contract-consumption'
import { assertCapitalPlanRevision, type CapitalPlanRevision } from './investment-plan-revisions'
import { assertSameEnterpriseScope, type EnterprisePeriod } from './context'
import { sameEnterprisePeriod } from './alternative'
import { capitalCashSchedule } from './capital-cash-schedule'
import { capitalPeriodCost } from './capital-plan'
import {
  cashTotalInPeriod,
  remainingContractObligations,
  MAX_ENTERPRISE_CASH_EVENTS,
  type CashEvent,
} from './contract-cash-schedule'

export interface SupplyChainContractCashInput {
  readonly timeline: ContractTransitionTimelineInput
  readonly prepayments: readonly PrepaymentRecognitionInput[]
  readonly capital: {
    readonly keep: CapitalPlanRevision | null
    readonly change: CapitalPlanRevision | null
  } | null
  readonly allocatedPeriodCost: { readonly keep: CostValue; readonly change: CostValue } | null
  /** 고정 변경 지급 일정 안의 부분집합이며 추가 지급 사건을 만들지 않습니다. */
  readonly paymentSubsets: readonly {
    readonly category: 'initial' | 'transition' | 'dual_operation'
    readonly contractRevisionId: string
    readonly cashEventId: string
  }[]
}
type Timeline = ReturnType<
  typeof import('./contract-transition-timeline').evaluateContractTransitionTimeline
>
type Prepayment = ReturnType<typeof import('./contract-consumption').recognizeContractPrepayment>
export interface SupplyChainContractCashResult {
  readonly contract: Timeline
  readonly futureCash: {
    readonly keep: CostValue
    readonly change: CostValue
    readonly incrementalOutflow: CostValue
    readonly cashSavings: CostValue
  }
  readonly prepayments: readonly Prepayment[]
  readonly capital: {
    readonly keep: CapitalCashView | null
    readonly change: CapitalCashView | null
  } | null
  readonly paymentSubsets: Readonly<Record<'initial' | 'transition' | 'dual_operation', CostValue>>
  readonly allocatedPeriodCostChange: CostValue | null
  readonly syntheticDependency: boolean
  readonly claimEligibility: { readonly realizedSavings: false }
}
export interface CapitalCashView {
  readonly period: EnterprisePeriod
  readonly periodCost: CostValue
  readonly futureOutflow: CostValue
  readonly initialCash: CostValue
  readonly obligations: ReturnType<typeof remainingContractObligations>
}

const negative = Decimal.fromInteger(-1)
function negate(cost: CostValue): CostValue {
  if (cost.status === 'calculated') return calculatedCost(cost.value.times(negative))
  if (cost.status === 'unknown')
    return unknownCost(cost.reasonCode, cost.missingFields, cost.knownPartial?.times(negative))
  return cost
}
const difference = (before: CostValue, after: CostValue) => sumCosts([after, negate(before)])

/** 기존 고정 계약 계산을 연결하고 기간 원가·배부·미사용 권리와 현금을 구분합니다. */
export function evaluateSupplyChainContractCash(
  input: SupplyChainContractCashInput,
): SupplyChainContractCashResult {
  const contract = evaluateContractTransitionTimeline(input.timeline)
  const { currency, asOf } = input.timeline
  const zero = Money.zero(currency)
  const asCost = (value: Money | CostValue): CostValue =>
    value instanceof Money ? calculatedCost(value) : value
  const assertCurrency = (cost: CostValue) => {
    if (cost.status === 'calculated') zero.plus(cost.value)
    else if (cost.status === 'unknown' && cost.knownPartial) zero.plus(cost.knownPartial)
  }
  const allContracts = [...input.timeline.keep, ...input.timeline.change]
  if (
    input.prepayments.length > allContracts.length ||
    input.paymentSubsets.length > MAX_ENTERPRISE_CASH_EVENTS
  )
    throw new InvalidInputError(
      'inputs',
      '고정 계약 수와 기존 지급 사건 한도 안에서 투영해야 합니다.',
    )
  const prepaymentIds = new Set<string>()
  const prepayments = input.prepayments.map((row) => {
    assertSameEnterpriseScope(input.timeline, row)
    const packet = allContracts.find(
      ({ contract: fixed }) =>
        fixed.id.toLowerCase() === row.contractRevision.revisionId.toLowerCase() &&
        fixed.entityId.toLowerCase() === row.contractRevision.entityId.toLowerCase(),
    )
    if (
      !packet ||
      prepaymentIds.has(packet.contract.id.toLowerCase()) ||
      row.asOf !== asOf ||
      row.prepaid.currency !== currency ||
      Date.parse(row.servicePeriod.start) < Date.parse(packet.contract.effectivePeriod.start) ||
      Date.parse(row.servicePeriod.end) > Date.parse(packet.contract.effectivePeriod.end) ||
      row.servicePeriod.timeZone !== packet.contract.effectivePeriod.timeZone ||
      (row.confidence === 'confirmed' && packet.contract.status !== 'executed')
    )
      throw new InvalidInputError(
        'prepayments',
        '같은 고정 계약·통화·시각·서비스 기간의 선납 근거가 필요합니다.',
      )
    prepaymentIds.add(packet.contract.id.toLowerCase())
    const paid = packet.contract.paymentEvents
      .filter(
        (event) =>
          event.kind === 'payment' &&
          event.paymentStatus === 'paid' &&
          Date.parse(event.at) <= Date.parse(asOf),
      )
      .reduce((total, event) => total.minus(event.amount), zero)
    if (row.prepaid.compare(paid) > 0)
      throw new InvalidInputError(
        'prepaid',
        '선납액을 고정 지급 완료 사건보다 크게 만들 수 없습니다.',
      )
    for (const event of row.futurePayments) {
      const fixed = packet.contract.paymentEvents.find((candidate) => candidate.id === event.id)
      if (
        !fixed ||
        fixed.at !== event.at ||
        !fixed.amount.equals(event.amount) ||
        fixed.kind !== event.kind ||
        fixed.paymentStatus !== event.paymentStatus ||
        fixed.confidence !== event.confidence
      )
        throw new InvalidInputError(
          'futurePayments',
          '선납의 향후 지급은 기존 고정 사건과 같아야 합니다.',
        )
    }
    return recognizeContractPrepayment(row)
  })
  let syntheticDependency =
    contract.syntheticDependency ||
    input.prepayments.some(
      (row) =>
        row.confidence === 'hypothesis' ||
        row.evidence.some((ref) => ref.dataType === 'synthetic_fixture'),
    )
  const capitalView = (revision: CapitalPlanRevision | null): CapitalCashView | null => {
    if (!revision) return null
    assertCapitalPlanRevision(revision)
    assertSameEnterpriseScope(input.timeline, revision)
    if (
      !sameEnterprisePeriod(revision.period, input.timeline.period) ||
      allContracts.some(
        ({ contract: fixed }) => fixed.id.toLowerCase() === revision.id.toLowerCase(),
      )
    )
      throw new InvalidInputError(
        'capital',
        '같은 기간의 자본 지급은 계약 지급과 중복될 수 없습니다.',
      )
    const plan = revision.plan
    const planCurrency =
      plan.kind === 'purchase' ? plan.purchasePrice.currency : plan.monthlyRent.currency
    if (planCurrency !== currency)
      throw new InvalidInputError('capital.currency', '같은 원통화의 자본 현금을 비교해야 합니다.')
    syntheticDependency ||=
      plan.confidence === 'hypothesis' ||
      plan.evidence.some((ref) => ref.dataType === 'synthetic_fixture')
    const schedule = capitalCashSchedule(
      plan,
      revision.period,
      revision.payments,
      revision.quotedSale,
    )
    const futureOutflow = contract.comparisonPeriod
      ? cashTotalInPeriod(
          input.timeline,
          contract.comparisonPeriod,
          currency,
          schedule.events,
        ).times(negative)
      : zero
    const overdue = schedule.events.some(
      (event) =>
        event.kind === 'payment' &&
        event.paymentStatus === 'due' &&
        !event.amount.isZero() &&
        Date.parse(event.at) < Math.max(Date.parse(asOf), Date.parse(input.timeline.period.start)),
    )
    const initialCash = contract.comparisonPeriod
      ? capitalCashSchedule(plan, contract.comparisonPeriod, []).outflow
      : zero
    return {
      period: { ...revision.period },
      periodCost: capitalPeriodCost(plan, revision.recognitionMonths),
      futureOutflow: overdue
        ? unknownCost('PAYMENT_TIMING_UNCONFIRMED', ['paymentTiming'], futureOutflow)
        : calculatedCost(futureOutflow),
      initialCash: calculatedCost(initialCash),
      obligations: remainingContractObligations(input.timeline, currency, schedule.events, asOf),
    }
  }
  const capital = input.capital
    ? { keep: capitalView(input.capital.keep), change: capitalView(input.capital.change) }
    : null
  const keep = sumCosts([
    asCost(contract.cash.keepOutflow),
    capital?.keep?.futureOutflow ?? calculatedCost(zero),
  ])
  const change = sumCosts([
    asCost(contract.cash.switchOutflow),
    capital?.change?.futureOutflow ?? calculatedCost(zero),
  ])
  const capitalIncrement = difference(
    capital?.keep?.futureOutflow ?? calculatedCost(zero),
    capital?.change?.futureOutflow ?? calculatedCost(zero),
  )
  const incrementalOutflow = sumCosts([contract.incrementalOutflow, capitalIncrement])
  let allocatedPeriodCostChange: CostValue | null = null
  if (input.allocatedPeriodCost) {
    assertCurrency(input.allocatedPeriodCost.keep)
    assertCurrency(input.allocatedPeriodCost.change)
    allocatedPeriodCostChange = difference(
      input.allocatedPeriodCost.keep,
      input.allocatedPeriodCost.change,
    )
  }
  const subsetEvents: Record<'initial' | 'transition' | 'dual_operation', CashEvent[]> = {
    initial: [],
    transition: [],
    dual_operation: [],
  }
  const subsetIds = new Set<string>()
  for (const ref of input.paymentSubsets) {
    const packet = input.timeline.change.find(
      ({ contract: fixed }) => fixed.id.toLowerCase() === ref.contractRevisionId.toLowerCase(),
    )
    const event = packet?.contract.paymentEvents.find((row) => row.id === ref.cashEventId)
    const id = ref.contractRevisionId.toLowerCase() + ':' + ref.cashEventId
    if (
      !event ||
      event.kind !== 'payment' ||
      subsetIds.has(id) ||
      !['initial', 'transition', 'dual_operation'].includes(ref.category)
    )
      throw new InvalidInputError(
        'paymentSubsets',
        '고정 변경 지급의 중복 없는 부분집합이 필요합니다.',
      )
    subsetIds.add(id)
    subsetEvents[ref.category].push({ ...event, id })
  }
  const subset = (category: keyof typeof subsetEvents) =>
    calculatedCost(
      contract.comparisonPeriod
        ? cashTotalInPeriod(
            input.timeline,
            contract.comparisonPeriod,
            currency,
            subsetEvents[category],
          ).times(negative)
        : zero,
    )
  return {
    contract,
    futureCash: { keep, change, incrementalOutflow, cashSavings: negate(incrementalOutflow) },
    prepayments,
    capital,
    paymentSubsets: {
      initial: subset('initial'),
      transition: subset('transition'),
      dual_operation: subset('dual_operation'),
    },
    allocatedPeriodCostChange,
    syntheticDependency,
    claimEligibility: { realizedSavings: false },
  }
}
