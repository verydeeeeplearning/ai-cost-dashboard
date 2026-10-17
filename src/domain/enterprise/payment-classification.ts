import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { calculatedCost, unknownCost } from '@/domain/value-objects/cost-value'
import type { CommercialContractRevision } from './commercial-contract'
import { assertCommercialContractRevision } from './commercial-contract'
import {
  assertEnterpriseEvidenceRef,
  assertEnterpriseScope,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  type EnterpriseEvidenceRef,
  type EnterprisePeriod,
  type EnterpriseScope,
} from './context'
import { cashEventsInPeriod } from './contract-cash-schedule'

export interface PaymentClassificationLine {
  readonly contractRevisionId: string
  readonly cashEventId: string
  readonly phase: 'initial' | 'ongoing' | 'unknown'
  readonly nature: 'capital' | 'operating' | 'unknown'
  readonly evidence: readonly EnterpriseEvidenceRef[]
  readonly reason: string
}
export interface PaymentClassificationDocument extends EnterpriseScope {
  readonly id: string
  readonly schemaVersion: 1
  readonly policyVersion: 'fixed-payment-classification/1'
  readonly caseRevisionId: string
  readonly evaluationRunId: string
  readonly evaluationFingerprint: string
  readonly parentClassificationId: string | null
  readonly payloadHash: string
  readonly lines: readonly PaymentClassificationLine[]
  readonly createdAt: string
  readonly createdBy: string
  readonly syntheticDependency: true
}
export function assertPaymentClassification(value: PaymentClassificationDocument): void {
  assertEnterpriseScope(value)
  for (const field of ['id', 'caseRevisionId', 'evaluationRunId', 'createdBy'] as const)
    assertEnterpriseUuid(value[field], field)
  if (value.parentClassificationId !== null)
    assertEnterpriseUuid(value.parentClassificationId, 'parentClassificationId')
  assertEnterpriseTimestamp(value.createdAt, 'createdAt')
  if (
    value.schemaVersion !== 1 ||
    value.policyVersion !== 'fixed-payment-classification/1' ||
    value.syntheticDependency !== true ||
    !/^[a-f0-9]{64}$/.test(value.payloadHash) ||
    !/^[a-f0-9]{64}$/.test(value.evaluationFingerprint) ||
    value.lines.length === 0 ||
    value.lines.length > 10000 ||
    value.parentClassificationId === value.id
  )
    throw new InvalidInputError(
      'classification',
      '고정 평가·버전·합성 구분·분류 행을 확인해야 합니다.',
    )
  const keys = new Set<string>()
  for (const line of value.lines) {
    assertEnterpriseUuid(line.contractRevisionId, 'contractRevisionId')
    const key = `${line.contractRevisionId.toLowerCase()}:${line.cashEventId}`
    if (
      !line.cashEventId ||
      line.cashEventId.length > 200 ||
      keys.has(key) ||
      !['initial', 'ongoing', 'unknown'].includes(line.phase) ||
      !['capital', 'operating', 'unknown'].includes(line.nature) ||
      !line.reason.trim() ||
      line.reason.length > 2000 ||
      line.evidence.length === 0
    )
      throw new InvalidInputError(
        'classification.lines',
        '중복 없는 고정 지급·단계·성격·근거·이유가 필요합니다.',
      )
    keys.add(key)
    for (const ref of line.evidence) assertEnterpriseEvidenceRef(ref, value)
  }
}
export function requirePaymentClassificationEvents(
  value: PaymentClassificationDocument,
  contracts: readonly CommercialContractRevision[],
) {
  assertPaymentClassification(value)
  for (const contract of contracts) {
    assertSameEnterpriseScope(value, contract)
    assertCommercialContractRevision(contract)
  }
  for (const line of value.lines) {
    const contract = contracts.find(
      (item) => item.id.toLowerCase() === line.contractRevisionId.toLowerCase(),
    )
    const event = contract?.paymentEvents.find((item) => item.id === line.cashEventId)
    if (!event || event.kind !== 'payment')
      throw new InvalidInputError(
        'classification.lines',
        '같은 고정 평가의 계약 지급 사건만 분류할 수 있습니다. 환급·매각·순운영 현금은 이 지출 분류에 포함하지 않습니다.',
      )
  }
}
export function summarizePaymentClassification(
  scope: EnterpriseScope,
  period: EnterprisePeriod,
  currency: string,
  contracts: readonly CommercialContractRevision[],
  classification: PaymentClassificationDocument | null,
) {
  if (classification) {
    assertSameEnterpriseScope(scope, classification)
    assertPaymentClassification(classification)
  }
  for (const contract of contracts) {
    assertSameEnterpriseScope(scope, contract)
    assertCommercialContractRevision(contract)
  }
  if (contracts.some((contract) => contract.currency !== currency))
    return {
      initialExpenditure: unknownCost('PAYMENT_CLASSIFICATION_CURRENCY_MISMATCH', ['currency']),
      capitalExpenditure: unknownCost('PAYMENT_CLASSIFICATION_CURRENCY_MISMATCH', ['currency']),
      missingPhaseEventRefs: [],
      missingNatureEventRefs: [],
      events: [],
      supportedCashKinds: ['payment'] as const,
      dimensionsMayOverlap: true as const,
    }
  const events = contracts.flatMap((contract) =>
    cashEventsInPeriod(scope, period, currency, contract.paymentEvents)
      .filter((event) => event.kind === 'payment')
      .map((event) => {
        const line = classification?.lines.find(
          (item) =>
            item.contractRevisionId.toLowerCase() === contract.id.toLowerCase() &&
            item.cashEventId === event.id,
        )
        return {
          contractRevisionId: contract.id,
          cashEventId: event.id,
          at: event.at,
          paymentStatus: event.paymentStatus,
          confidence: event.confidence,
          amount: event.amount.times(Decimal.fromInteger(-1)),
          phase: line?.phase ?? ('unknown' as const),
          nature: line?.nature ?? ('unknown' as const),
        }
      }),
  )
  const total = (field: 'phase' | 'nature', included: 'initial' | 'capital') => {
    const known = events
      .filter((event) => event[field] === included)
      .reduce((sum, event) => sum.plus(event.amount), Money.zero(currency))
    const missing = events
      .filter((event) => event[field] === 'unknown')
      .map((event) => ({
        contractRevisionId: event.contractRevisionId,
        cashEventId: event.cashEventId,
      }))
    return {
      value:
        !classification || events.length === 0 || missing.length
          ? unknownCost(
              !classification
                ? 'PAYMENT_CLASSIFICATION_UNSELECTED'
                : events.length === 0
                  ? 'FIXED_PAYMENT_SCHEDULE_UNAVAILABLE'
                  : 'PAYMENT_CLASSIFICATION_PARTIAL',
              [field],
              classification && events.some((event) => event[field] !== 'unknown')
                ? known
                : undefined,
            )
          : calculatedCost(known),
      missing,
    }
  }
  const initial = total('phase', 'initial'),
    capital = total('nature', 'capital')
  return {
    initialExpenditure: initial.value,
    capitalExpenditure: capital.value,
    missingPhaseEventRefs: initial.missing,
    missingNatureEventRefs: capital.missing,
    events,
    supportedCashKinds: ['payment'] as const,
    dimensionsMayOverlap: true as const,
  }
}
