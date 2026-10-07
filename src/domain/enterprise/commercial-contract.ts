import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterpriseEvidenceRef,
  assertEnterprisePeriod,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  type EnterpriseEvidenceRef,
  type EnterprisePeriod,
  type EnterpriseScope,
} from './context'
import { assertEnterpriseRevision, type EnterpriseRevision } from './revision'
import { assertCashEvents, type CashEvent } from './contract-cash-schedule'

/** 가격 발행 자료와 별도인 계약 개정입니다. 공개 가격 참조가 체결 상태를 만들지 않습니다. */
export interface CommercialContractRevision extends EnterpriseScope, EnterpriseRevision {
  readonly name: string
  readonly counterparty: string
  readonly status: 'hypothesis' | 'quote' | 'executed'
  readonly currency: string
  readonly effectivePeriod: EnterprisePeriod
  readonly publicPriceReleaseId: string | null
  readonly executedAt: string | null
  readonly renewalNoticeAt: string | null
  readonly renewalNoticeTimeZone: string | null
  readonly termination: 'non_cancellable' | 'cancellable' | 'unknown'
  readonly recognitionPolicyRevisionId: string | null
  readonly paymentEvents: readonly CashEvent[]
  readonly evidence: readonly EnterpriseEvidenceRef[]
}
export function assertCommercialContractRevision(contract: CommercialContractRevision): void {
  assertEnterpriseRevision(contract)
  assertSameEnterpriseScope(contract, contract)
  assertEnterprisePeriod(contract.effectivePeriod)
  if (
    !contract.name.trim() ||
    !contract.counterparty.trim() ||
    !['hypothesis', 'quote', 'executed'].includes(contract.status) ||
    !['non_cancellable', 'cancellable', 'unknown'].includes(contract.termination) ||
    contract.evidence.length === 0
  )
    throw new InvalidInputError('contract', '당사자·계약 상태·해지 조건·고정 근거가 필요하다.')
  for (const ref of contract.evidence) assertEnterpriseEvidenceRef(ref, contract)
  if (contract.recognitionPolicyRevisionId !== null)
    assertEnterpriseUuid(contract.recognitionPolicyRevisionId, 'recognitionPolicyRevisionId')
  if (contract.executedAt !== null) assertEnterpriseTimestamp(contract.executedAt, 'executedAt')
  if (contract.status === 'executed') {
    if (
      contract.executedAt === null ||
      !contract.evidence.some(
        (ref) => ref.scope === 'organization' && ref.dataType === 'commercial_contract',
      )
    )
      throw new InvalidInputError(
        'executedAt',
        '체결 계약은 조직 계약 근거와 체결 시각이 필요하다.',
      )
  } else if (contract.executedAt !== null)
    throw new InvalidInputError('executedAt', '가정·견적에 체결 사실을 기록할 수 없다.')
  if ((contract.renewalNoticeAt === null) !== (contract.renewalNoticeTimeZone === null))
    throw new InvalidInputError(
      'renewalNoticeTimeZone',
      '갱신 통보 시각과 시간대를 함께 기록해야 한다.',
    )
  if (contract.renewalNoticeAt !== null) {
    assertEnterpriseTimestamp(contract.renewalNoticeAt, 'renewalNoticeAt')
    assertEnterprisePeriod({
      start: contract.renewalNoticeAt,
      end: new Date(Date.parse(contract.renewalNoticeAt) + 1).toISOString(),
      timeZone: contract.renewalNoticeTimeZone!,
    })
  }
  assertCashEvents(contract, contract.currency, contract.paymentEvents)
  for (const event of contract.paymentEvents)
    if (
      event.originRevision.entityId.toLowerCase() !== contract.entityId.toLowerCase() ||
      event.originRevision.revisionId.toLowerCase() !== contract.id.toLowerCase() ||
      (event.confidence === 'confirmed' && contract.status !== 'executed')
    )
      throw new InvalidInputError(
        'paymentEvents',
        '지급은 같은 계약 개정이며 가정·견적을 확정 지급 의무로 승격할 수 없다.',
      )
  for (const event of contract.paymentEvents)
    if (
      event.paymentStatus === 'due' &&
      event.confidence === 'confirmed' &&
      contract.termination === 'unknown'
    )
      throw new InvalidInputError(
        'termination',
        '해지 조건이 미확인이면 잔여 지급을 확정 의무로 만들 수 없다.',
      )
}
