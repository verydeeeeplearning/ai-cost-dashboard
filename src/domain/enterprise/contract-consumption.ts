import { InvalidInputError } from '@/domain/errors/domain-error'
import { calculatedCost, unknownCost, type CostValue } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import {
  assertEnterpriseEvidenceRef,
  assertEnterprisePeriod,
  assertEnterpriseTimestamp,
  assertSameEnterpriseScope,
  parseEnterpriseDecimal,
  type EnterpriseScope,
  type EnterprisePeriod,
  type EnterpriseEvidenceRef,
} from './context'
import { assertEnterpriseRevisionRef, type EnterpriseRevisionRef } from './revision'
import { remainingContractObligations, type CashEvent } from './contract-cash-schedule'
import { decimalRational, multiplyRational, rational, roundRational12 } from './discount-factor'

export interface ContractConsumptionEvent extends EnterpriseScope {
  readonly id: string
  readonly contractRevision: EnterpriseRevisionRef
  readonly at: string
  readonly kind: 'addition' | 'consumption' | 'expiration'
  readonly value: string
  readonly unit: string
  readonly sku: string
  readonly region: string
  readonly evidence: readonly EnterpriseEvidenceRef[]
}
export interface ContractConsumptionInput extends EnterpriseScope {
  readonly contractRevision: EnterpriseRevisionRef
  readonly period: EnterprisePeriod
  readonly unit: string
  readonly sku: string
  readonly region: string
  readonly opening: string
  readonly closing: string
  readonly expiresAt: string | null
  readonly events: readonly ContractConsumptionEvent[]
}

function nonnegative(value: string, field: string): Decimal {
  const result = parseEnterpriseDecimal(value, field)
  if (result.isNegative()) throw new InvalidInputError(field, '잔액과 사용량은 0 이상이어야 한다.')
  return result
}

/** 우선 소비 순서는 사건의 실제 시각·고정 ID입니다. 다른 SKU·지역·단위·개정은 자동 대응하지 않습니다. */
export function reconcileContractConsumption(input: ContractConsumptionInput) {
  assertEnterpriseRevisionRef(input.contractRevision)
  assertEnterprisePeriod(input.period)
  assertSameEnterpriseScope(input, input)
  if (!input.unit || !input.sku || !input.region || input.events.length > 10000)
    throw new InvalidInputError('consumption', '단위·SKU·지역 또는 사건 수를 확인해야 한다.')
  if (input.expiresAt !== null) assertEnterpriseTimestamp(input.expiresAt, 'expiresAt')
  const opening = nonnegative(input.opening, 'opening'),
    expectedClosing = nonnegative(input.closing, 'closing')
  let closing = opening,
    additions = Decimal.ZERO,
    consumed = Decimal.ZERO,
    expired = Decimal.ZERO
  const ids = new Set<string>()
  const events = input.events.toSorted(
    (a, b) => Date.parse(a.at) - Date.parse(b.at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  )
  for (const event of events) {
    assertSameEnterpriseScope(input, event)
    assertEnterpriseTimestamp(event.at, 'event.at')
    assertEnterpriseRevisionRef(event.contractRevision)
    if (!event.id || ids.has(event.id))
      throw new InvalidInputError('event.id', '같은 사용 사건을 두 번 반영할 수 없다.')
    ids.add(event.id)
    if (
      event.unit !== input.unit ||
      event.sku !== input.sku ||
      event.region !== input.region ||
      event.contractRevision.entityId.toLowerCase() !==
        input.contractRevision.entityId.toLowerCase() ||
      event.contractRevision.revisionId.toLowerCase() !==
        input.contractRevision.revisionId.toLowerCase()
    )
      throw new InvalidInputError('event', '계약 개정·SKU·지역·단위가 다르다.')
    const at = Date.parse(event.at)
    if (at < Date.parse(input.period.start) || at >= Date.parse(input.period.end))
      throw new InvalidInputError('event.at', '사용 사건은 지정 기간 안에 있어야 한다.')
    if (event.evidence.length === 0)
      throw new InvalidInputError('evidence', '사용 사건의 고정 근거가 필요하다.')
    for (const ref of event.evidence) assertEnterpriseEvidenceRef(ref, input)
    const value = nonnegative(event.value, 'event.value')
    if (event.kind === 'addition') {
      if (input.expiresAt !== null && at >= Date.parse(input.expiresAt))
        throw new InvalidInputError('expiresAt', '만료된 권리에 사용량을 추가할 수 없다.')
      additions = additions.plus(value)
      closing = closing.plus(value)
    } else if (event.kind === 'consumption') {
      if (input.expiresAt !== null && at >= Date.parse(input.expiresAt))
        throw new InvalidInputError('expiresAt', '만료분을 다시 소비할 수 없다.')
      consumed = consumed.plus(value)
      closing = closing.minus(value)
    } else if (event.kind === 'expiration') {
      if (input.expiresAt === null || at < Date.parse(input.expiresAt))
        throw new InvalidInputError('expiresAt', '만료 사건은 명시한 만료 시각 이후여야 한다.')
      expired = expired.plus(value)
      closing = closing.minus(value)
    } else throw new InvalidInputError('event.kind', '지원하지 않는 사용 사건이다.')
    if (closing.isNegative())
      throw new InvalidInputError('closing', '기초·추가 잔액보다 많이 소비하거나 만료할 수 없다.')
  }
  if (!closing.equals(expectedClosing))
    throw new InvalidInputError('closing', '기초+추가-소비-만료와 기말 잔액이 다르다.')
  if (
    input.expiresAt !== null &&
    Date.parse(input.expiresAt) < Date.parse(input.period.end) &&
    !closing.isZero()
  )
    throw new InvalidInputError('expiration', '기간 안에 만료한 잔액을 기말 권리로 남길 수 없다.')
  return { unit: input.unit, opening, additions, consumed, expired, closing, events }
}

export interface PrepaymentRecognitionInput extends EnterpriseScope {
  readonly contractRevision: EnterpriseRevisionRef
  readonly confidence: 'hypothesis' | 'confirmed'
  readonly evidence: readonly EnterpriseEvidenceRef[]
  readonly servicePeriod: EnterprisePeriod
  readonly prepaid: Money
  readonly serviceMonths: number
  readonly elapsedMonths: number
  readonly asOf: string
  readonly futurePayments: readonly CashEvent[]
  readonly refund:
    | { readonly kind: 'non_refundable' }
    | { readonly kind: 'unknown' }
    | {
        readonly kind: 'quoted'
        readonly amount: Money
        readonly evidence: readonly EnterpriseEvidenceRef[]
      }
}

/** 관리상 균등 원가이며 법정 회계 정책이 아닙니다. 미사용 권리는 자동 현금 환급·회피액이 아닙니다. */
export function recognizeContractPrepayment(input: PrepaymentRecognitionInput) {
  assertEnterpriseRevisionRef(input.contractRevision)
  assertEnterprisePeriod(input.servicePeriod)
  assertEnterpriseTimestamp(input.asOf, 'asOf')
  if (Date.parse(input.asOf) < Date.parse(input.servicePeriod.start))
    throw new InvalidInputError('asOf', '선납 인식 시각은 서비스 시작 이전일 수 없다.')
  assertSameEnterpriseScope(input, input)
  if (
    !Number.isSafeInteger(input.serviceMonths) ||
    input.serviceMonths < 1 ||
    input.serviceMonths > 1200 ||
    !Number.isSafeInteger(input.elapsedMonths) ||
    input.elapsedMonths < 0 ||
    input.elapsedMonths > input.serviceMonths
  )
    throw new InvalidInputError('months', '서비스 월수는 1~1200이며 경과 월수는 그 안이어야 한다.')
  if (
    input.prepaid.isNegative() ||
    !['hypothesis', 'confirmed'].includes(input.confidence) ||
    input.evidence.length === 0
  )
    throw new InvalidInputError('prepaid', '선납 금액·근거 수준·고정 근거를 확인해야 한다.')
  for (const ref of input.evidence) assertEnterpriseEvidenceRef(ref, input)
  const total = decimalRational(input.prepaid.amount.toString())
  const recognitionAt = (month: number) =>
    Money.of(
      roundRational12(
        multiplyRational(total, rational(BigInt(month), BigInt(input.serviceMonths))),
      ),
      input.prepaid.currency,
    )
  const recognized = recognitionAt(input.elapsedMonths),
    unused = input.prepaid.minus(recognized)
  const monthlyRecognition = Array.from({ length: input.serviceMonths }, (_, month) =>
    recognitionAt(month + 1).minus(recognitionAt(month)),
  )
  for (const payment of input.futurePayments) {
    if (
      payment.originRevision.entityId.toLowerCase() !==
        input.contractRevision.entityId.toLowerCase() ||
      payment.originRevision.revisionId.toLowerCase() !==
        input.contractRevision.revisionId.toLowerCase()
    )
      throw new InvalidInputError('futurePayments', '향후 지급은 같은 계약 개정의 사건이어야 한다.')
  }
  const obligations = remainingContractObligations(
    input,
    input.prepaid.currency,
    input.futurePayments,
    input.asOf,
  )
  let refundable: CostValue
  if (input.refund.kind === 'non_refundable')
    refundable = calculatedCost(Money.zero(input.prepaid.currency))
  else if (input.refund.kind === 'unknown')
    refundable = unknownCost('REFUND_TERMS_UNCONFIRMED', ['refund'])
  else {
    if (input.refund.evidence.length === 0)
      throw new InvalidInputError('refund.evidence', '환급액은 별도 고정 근거가 필요하다.')
    for (const ref of input.refund.evidence) assertEnterpriseEvidenceRef(ref, input)
    if (input.refund.amount.isNegative() || input.refund.amount.compare(unused) > 0)
      throw new InvalidInputError('refund.amount', '환급 견적은 0 이상 미사용 금액 이하여야 한다.')
    refundable = calculatedCost(input.refund.amount)
  }
  return {
    paid: input.prepaid,
    monthlyRecognition,
    recognized,
    unused,
    futurePayments: obligations.futureConfirmed.plus(obligations.futureHypothetical),
    obligations,
    refundable,
    confidence: input.confidence,
  }
}
