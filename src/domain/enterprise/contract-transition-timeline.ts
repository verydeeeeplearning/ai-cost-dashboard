import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import {
  calculatedCost,
  unknownCost,
  notApplicableCost,
  sumCosts,
  type CostValue,
} from '@/domain/value-objects/cost-value'
import {
  assertEnterprisePeriod,
  assertEnterpriseTimestamp,
  assertSameEnterpriseScope,
  type EnterpriseScope,
  type EnterprisePeriod,
} from './context'
import {
  assertEnterpriseRevision,
  assertEnterpriseProvenance,
  type EnterpriseRevision,
  type EnterpriseRevisionRef,
  type EnterpriseProvenance,
} from './revision'
import {
  assertCommercialContractRevision,
  type CommercialContractRevision,
} from './commercial-contract'
import {
  compareContractCashSchedules,
  remainingContractObligations,
  type CashEvent,
} from './contract-cash-schedule'
import { decimalRational, multiplyRational, rational, roundRational12 } from './discount-factor'

/** 금액은 고정 지급 사건에서 가져오며, 임의 금액이나 정책 payload를 HTTP로 받지 않는다. */
export interface ContractTransitionRecognitionRevision extends EnterpriseScope, EnterpriseRevision {
  readonly contractRevision: EnterpriseRevisionRef
  readonly method: 'as_reported' | 'calendar_days' | 'equal_months'
  readonly provenance: EnterpriseProvenance
  readonly lines: readonly {
    readonly cashEventId: string
    readonly servicePeriod: EnterprisePeriod
    readonly inclusion: 'included' | 'excluded'
    readonly exclusionReason: string | null
  }[]
}
export interface FixedTransitionContract {
  readonly contract: CommercialContractRevision
  readonly recognition: ContractTransitionRecognitionRevision | null
}
export interface ContractTransitionTimelineInput extends EnterpriseScope {
  readonly currency: string
  readonly period: EnterprisePeriod
  readonly asOf: string
  readonly keep: readonly FixedTransitionContract[]
  readonly change: readonly FixedTransitionContract[]
}
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
const eventKey = (c: CommercialContractRevision, event: CashEvent) =>
  `${c.id.toLowerCase()}:${event.id}`

function validatePacket(scope: EnterpriseScope, currency: string, packet: FixedTransitionContract) {
  const { contract, recognition } = packet
  assertCommercialContractRevision(contract)
  assertSameEnterpriseScope(scope, contract)
  if (contract.schemaVersion !== 1 || contract.currency !== currency)
    throw new InvalidInputError('contract', '동일 조직·모드·통화의 지원 계약 개정이 필요하다.')
  if (!recognition) return
  assertEnterpriseRevision(recognition)
  assertEnterpriseProvenance(recognition.provenance)
  assertSameEnterpriseScope(contract, recognition)
  if (
    recognition.schemaVersion !== 1 ||
    !same(recognition.id, contract.recognitionPolicyRevisionId ?? '') ||
    !same(recognition.contractRevision.entityId, contract.entityId) ||
    !same(recognition.contractRevision.revisionId, contract.id) ||
    !['as_reported', 'calendar_days', 'equal_months'].includes(recognition.method) ||
    recognition.lines.length !== contract.paymentEvents.length
  )
    throw new InvalidInputError(
      'recognitionPolicyRevisionId',
      '정책·계약·지급 사건의 고정 대응이 필요하다.',
    )
  const ids = new Set<string>()
  for (const line of recognition.lines) {
    assertEnterprisePeriod(line.servicePeriod)
    if (
      ids.has(line.cashEventId) ||
      !contract.paymentEvents.some((event) => event.id === line.cashEventId) ||
      line.servicePeriod.timeZone !== contract.effectivePeriod.timeZone ||
      Date.parse(line.servicePeriod.start) < Date.parse(contract.effectivePeriod.start) ||
      Date.parse(line.servicePeriod.end) > Date.parse(contract.effectivePeriod.end) ||
      !['included', 'excluded'].includes(line.inclusion) ||
      (line.inclusion === 'excluded' && !line.exclusionReason?.trim()) ||
      (line.inclusion === 'included' && line.exclusionReason !== null)
    )
      throw new InvalidInputError(
        'recognition.lines',
        '지급 사건·서비스 기간·명시 제외 사유를 중복 없이 대사해야 한다.',
      )
    ids.add(line.cashEventId)
  }
}
function packets(
  scope: EnterpriseScope,
  currency: string,
  values: readonly FixedTransitionContract[],
) {
  if (values.length === 0 || values.length > 1000)
    throw new InvalidInputError('contracts', '유지·전환 고정 계약은 각각 1~1000개여야 한다.')
  const revisions = new Set<string>(),
    entities = new Set<string>()
  for (const packet of values) {
    validatePacket(scope, currency, packet)
    const { contract } = packet
    if (revisions.has(contract.id.toLowerCase()) || entities.has(contract.entityId.toLowerCase()))
      throw new InvalidInputError('contracts', '같은 계약·개정을 한 관점에 중복 포함할 수 없다.')
    revisions.add(contract.id.toLowerCase())
    entities.add(contract.entityId.toLowerCase())
  }
  return values.flatMap(({ contract }) =>
    contract.paymentEvents.map((event) => ({ ...event, id: eventKey(contract, event) })),
  )
}
function localDate(at: string, zone: string) {
  const values = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(new Date(at))
  const p = (name: string) => Number(values.find((v) => v.type === name)?.value)
  if (
    p('hour') !== 0 ||
    p('minute') !== 0 ||
    p('second') !== 0 ||
    new Date(at).getUTCMilliseconds() !== 0
  )
    return null
  const day = new Date(0)
  day.setUTCFullYear(p('year'), p('month') - 1, p('day'))
  day.setUTCHours(0, 0, 0, 0)
  return { year: p('year'), month: p('month'), day: p('day'), ordinal: day.getTime() / 86400000 }
}
function recognized(
  packet: FixedTransitionContract,
  horizon: EnterprisePeriod | null,
  currency: string,
): CostValue {
  if (!horizon) return notApplicableCost('NO_REMAINING_REVIEW_PERIOD')
  const policy = packet.recognition
  if (!policy) return unknownCost('RECOGNITION_POLICY_UNCONFIRMED', ['recognitionPolicyRevisionId'])
  const rows = policy.lines.map((line) => {
    if (line.inclusion === 'excluded') return notApplicableCost('RECOGNITION_EVENT_EXCLUDED')
    const event = packet.contract.paymentEvents.find((event) => event.id === line.cashEventId)!
    const start = Math.max(Date.parse(horizon.start), Date.parse(line.servicePeriod.start)),
      end = Math.min(Date.parse(horizon.end), Date.parse(line.servicePeriod.end))
    if (start >= end) return calculatedCost(Money.zero(currency))
    if (horizon.timeZone !== line.servicePeriod.timeZone)
      return unknownCost('RECOGNITION_TIME_ZONE_UNCONFIRMED', ['period.timeZone'])
    const expense = event.amount.times(Decimal.fromInteger(-1))
    if (policy.method === 'as_reported')
      return start === Date.parse(line.servicePeriod.start) &&
        end === Date.parse(line.servicePeriod.end)
        ? calculatedCost(expense)
        : unknownCost('PARTIAL_PERIOD_POLICY_MISSING', ['recognitionPolicyRevisionId'])
    const origin = localDate(line.servicePeriod.start, horizon.timeZone),
      finish = localDate(line.servicePeriod.end, horizon.timeZone),
      a = localDate(new Date(start).toISOString(), horizon.timeZone),
      b = localDate(new Date(end).toISOString(), horizon.timeZone)
    if (
      !origin ||
      !finish ||
      !a ||
      !b ||
      (policy.method === 'equal_months' && [origin, finish, a, b].some((d) => d.day !== 1))
    )
      return unknownCost('TRANSITION_RECOGNITION_BOUNDARY_UNCONFIRMED', ['asOf'])
    const position = (d: NonNullable<typeof origin>) =>
      policy.method === 'equal_months'
        ? (d.year - origin.year) * 12 + d.month - origin.month
        : d.ordinal - origin.ordinal
    const whole = position(finish)
    if (whole <= 0)
      throw new InvalidInputError('recognition.period', '인식할 전체 기간이 필요하다.')
    const cumulative = (d: NonNullable<typeof origin>) =>
      roundRational12(
        multiplyRational(
          decimalRational(expense.amount),
          rational(BigInt(position(d)), BigInt(whole)),
        ),
      )
    return calculatedCost(Money.of(cumulative(b).minus(cumulative(a)), currency))
  })
  return sumCosts(rows)
}
function delta(before: CostValue, after: CostValue): CostValue {
  if (before.status === 'calculated' && after.status === 'calculated')
    return calculatedCost(after.value.minus(before.value))
  if (before.status === 'not_applicable' && after.status === 'not_applicable')
    return notApplicableCost('NO_REMAINING_REVIEW_PERIOD')
  return unknownCost('RECOGNITION_POLICY_UNCONFIRMED', [
    ...new Set([
      ...(before.status === 'unknown' ? before.missingFields : []),
      ...(after.status === 'unknown' ? after.missingFields : []),
    ]),
  ])
}
/** 전환 시점은 비교 구간을 바꾸며, 고정 지급·의무·서비스 기간을 재작성하지 않는다. */
export function evaluateContractTransitionTimeline(input: ContractTransitionTimelineInput) {
  assertEnterprisePeriod(input.period)
  assertEnterpriseTimestamp(input.asOf, 'asOf')
  assertSameEnterpriseScope(input, input)
  const keepEvents = packets(input, input.currency, input.keep),
    originalChange = packets(input, input.currency, input.change)
  const keepById = new Map(input.keep.map((p) => [p.contract.id.toLowerCase(), p]))
  for (const packet of input.change) {
    const previous = keepById.get(packet.contract.id.toLowerCase())
    if (
      previous &&
      (previous.contract.payloadHash !== packet.contract.payloadHash ||
        previous.recognition?.payloadHash !== packet.recognition?.payloadHash)
    )
      throw new InvalidInputError(
        'payloadHash',
        '동일 고정 개정·정책을 서로 다른 본문으로 사용할 수 없다.',
      )
  }
  const missing = keepEvents.filter(
    (event) =>
      event.kind === 'payment' &&
      event.paymentStatus === 'due' &&
      !originalChange.some((row) => row.id === event.id),
  )
  const preserved = keepEvents.filter(
    (event) =>
      (event.paymentStatus === 'paid' || missing.some((row) => row.id === event.id)) &&
      !originalChange.some((row) => row.id === event.id),
  )
  const changeEvents = [...originalChange, ...preserved]
  const unknownTerms = [...input.keep, ...input.change].some(
    (packet) => packet.contract.termination === 'unknown',
  )
  const cutoff = Math.max(Date.parse(input.period.start), Date.parse(input.asOf))
  const horizon =
    cutoff < Date.parse(input.period.end)
      ? { ...input.period, start: new Date(cutoff).toISOString() }
      : null
  const zero = Money.zero(input.currency)
  const raw = horizon
    ? compareContractCashSchedules(input, horizon, input.currency, keepEvents, changeEvents)
    : {
        keepCash: zero,
        keepOutflow: zero,
        switchCash: zero,
        switchOutflow: zero,
        incrementalOutflow: zero,
      }
  const overdue = (events: readonly CashEvent[]) =>
    events
      .filter(
        (event) =>
          event.kind === 'payment' &&
          event.paymentStatus === 'due' &&
          !event.amount.isZero() &&
          Date.parse(event.at) < cutoff,
      )
      .map((event) => event.id)
  const keepOverdue = overdue(keepEvents),
    changeOverdue = overdue(changeEvents)
  const reasons = unknownTerms ? ['termination'] : missing.length ? ['change'] : []
  const switchBlocked = reasons.length > 0 || changeOverdue.length > 0
  const cash = (value: Money, blocked: boolean, fields: readonly string[]): Money | CostValue =>
    blocked
      ? unknownCost(
          fields.includes('paymentTiming')
            ? 'PAYMENT_TIMING_UNCONFIRMED'
            : 'TRANSITION_SCOPE_UNCONFIRMED',
          fields,
          value,
        )
      : value
  const recognitionChange = [
    ...input.change,
    ...input.keep.filter(
      (p) =>
        missing.some(
          (event) => event.originRevision.revisionId.toLowerCase() === p.contract.id.toLowerCase(),
        ) && !input.change.some((c) => same(c.contract.id, p.contract.id)),
    ),
  ]
  const keepCost = sumCosts(input.keep.map((p) => recognized(p, horizon, input.currency))),
    changeCost = sumCosts(recognitionChange.map((p) => recognized(p, horizon, input.currency)))
  const newer = input.change.filter((packet) => !keepById.has(packet.contract.id.toLowerCase()))
  const overlaps: { keepRevisionId: string; changeRevisionId: string; period: EnterprisePeriod }[] =
    []
  if (horizon)
    for (const old of input.keep)
      for (const next of newer) {
        const start = Math.max(
            cutoff,
            Date.parse(old.contract.effectivePeriod.start),
            Date.parse(next.contract.effectivePeriod.start),
          ),
          end = Math.min(
            Date.parse(input.period.end),
            Date.parse(old.contract.effectivePeriod.end),
            Date.parse(next.contract.effectivePeriod.end),
          )
        if (start < end)
          overlaps.push({
            keepRevisionId: old.contract.id,
            changeRevisionId: next.contract.id,
            period: {
              ...input.period,
              start: new Date(start).toISOString(),
              end: new Date(end).toISOString(),
            },
          })
      }
  const ranges = overlaps
    .map((row) => [Date.parse(row.period.start), Date.parse(row.period.end)] as const)
    .toSorted((a, b) => a[0] - b[0])
  let hoursMs = 0,
    end = -Infinity
  for (const range of ranges) {
    hoursMs += Math.max(0, range[1] - Math.max(end, range[0]))
    end = Math.max(end, range[1])
  }
  const paidBefore = (events: readonly CashEvent[]) =>
    events
      .filter((event) => event.paymentStatus === 'paid' && Date.parse(event.at) < cutoff)
      .reduce((sum, event) => sum.plus(event.amount.times(Decimal.fromInteger(-1))), zero)
  return {
    organizationId: input.organizationId,
    dataMode: input.dataMode,
    asOf: input.asOf,
    comparisonPeriod: horizon,
    policyVersion: 'contract-transition-timeline/1' as const,
    syntheticDependency: [...input.keep, ...input.change].some(
      (packet) =>
        packet.contract.status !== 'executed' ||
        packet.recognition?.provenance.syntheticDependency === true ||
        packet.contract.evidence.some((ref) => ref.dataType === 'synthetic_fixture'),
    ),
    cash: {
      keepCash: cash(raw.keepCash, keepOverdue.length > 0, ['paymentTiming']),
      keepOutflow: cash(raw.keepOutflow, keepOverdue.length > 0, ['paymentTiming']),
      switchCash: cash(raw.switchCash, switchBlocked, [
        ...reasons,
        ...(changeOverdue.length ? ['paymentTiming'] : []),
      ]),
      switchOutflow: cash(raw.switchOutflow, switchBlocked, [
        ...reasons,
        ...(changeOverdue.length ? ['paymentTiming'] : []),
      ]),
    },
    incrementalOutflow:
      switchBlocked || keepOverdue.length
        ? unknownCost(
            unknownTerms
              ? 'TERMINATION_TERMS_UNCONFIRMED'
              : missing.length
                ? 'REMAINING_OBLIGATIONS_OMITTED'
                : 'PAYMENT_TIMING_UNCONFIRMED',
            [...reasons, ...(keepOverdue.length || changeOverdue.length ? ['paymentTiming'] : [])],
            raw.incrementalOutflow,
          )
        : calculatedCost(raw.incrementalOutflow),
    periodCost: changeCost,
    periodCosts: { keep: keepCost, change: changeCost, incremental: delta(keepCost, changeCost) },
    keepObligations: remainingContractObligations(input, input.currency, keepEvents, input.asOf),
    changeObligations: remainingContractObligations(
      input,
      input.currency,
      changeEvents,
      input.asOf,
    ),
    missingObligations: missing.map((event) => event.id),
    preservedCashEventIds: preserved.map((event) => event.id),
    overdueObligations: { keep: keepOverdue, change: changeOverdue },
    sunk: { keep: paidBefore(keepEvents), change: paidBefore(changeEvents) },
    overlap: {
      status: 'calculated' as const,
      basis: 'fixed_contract_service_periods' as const,
      actualExecution: false as const,
      hours: Decimal.fromInteger(hoursMs).dividedBy(Decimal.fromInteger(3600000)).toString(),
      intervals: overlaps,
    },
    claimEligibility: { realizedSavings: false as const },
  }
}
