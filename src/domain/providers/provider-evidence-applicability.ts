import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import { assertEnterpriseRevision, type EnterpriseRevision } from '@/domain/enterprise/revision'
import {
  assertProviderBinding,
  assertProviderEvidenceLink,
  providerNumber,
  providerText,
  type ProviderEvidenceLink,
  type ProviderEvidenceBindingManifest,
} from './provider-offering'

export const PROVIDER_EVIDENCE_CHANNELS = ['public_assessment', 'technical_measurement'] as const
export type ProviderEvidenceChannel = (typeof PROVIDER_EVIDENCE_CHANNELS)[number]
export interface ProviderApplicationFields {
  readonly channel: ProviderEvidenceChannel
  readonly status: 'exact' | 'compatible' | 'approximate' | 'unknown' | 'not_applicable'
  readonly reason: string
  readonly differences: readonly string[]
  readonly evidence: ProviderEvidenceLink | null
  readonly assessment: { readonly score: string | null; readonly grade: string | null } | null
  readonly measurement: {
    readonly name: string
    readonly value: string
    readonly unit: string
  } | null
}
export interface ProviderApplicationHead extends EnterpriseScope {
  readonly entityId: string
  readonly offeringId: string
  readonly offeringRevisionId: string
  readonly channel: ProviderEvidenceChannel
  readonly currentRevisionId: string
  readonly generation: number
}
export interface ProviderApplicationRevision
  extends EnterpriseRevision, EnterpriseScope, ProviderApplicationFields {
  readonly offeringId: string
  readonly offeringRevisionId: string
  readonly binding: ProviderEvidenceBindingManifest | null
}
export function assertProviderApplicationFields(value: ProviderApplicationFields): void {
  if (
    !PROVIDER_EVIDENCE_CHANNELS.includes(value.channel) ||
    !['exact', 'compatible', 'approximate', 'unknown', 'not_applicable'].includes(value.status)
  )
    throw new InvalidInputError('channel', '독립 적용 상태가 필요합니다.')
  providerText(value.reason, 'reason')
  value.differences.forEach((item) => providerText(item, 'differences'))
  if (
    value.status === 'unknown' &&
    (value.evidence !== null || value.assessment !== null || value.measurement !== null)
  )
    throw new InvalidInputError('status', '미평가는 근거·점수·측정을 자동 채우지 않습니다.')
  if (value.status !== 'unknown' && value.evidence === null)
    throw new InvalidInputError('evidence', '적용 판단에는 정확한 고정 근거가 필요합니다.')
  if (value.evidence) assertProviderEvidenceLink(value.evidence)
  if (
    (value.channel === 'technical_measurement' && value.assessment !== null) ||
    (value.channel === 'public_assessment' && value.measurement !== null)
  )
    throw new InvalidInputError('channel', '공개 평가와 기술 측정은 독립 상태입니다.')
  if (
    value.status === 'not_applicable' &&
    (value.assessment !== null || value.measurement !== null)
  )
    throw new InvalidInputError('status', '미적용 근거로 평가·측정 값을 채택하지 않습니다.')
  if (value.assessment) {
    if (value.assessment.score !== null) providerNumber(value.assessment.score, 'score')
    if (value.assessment.grade !== null) providerText(value.assessment.grade, 'grade')
    if (value.assessment.score === null && value.assessment.grade === null)
      throw new InvalidInputError('assessment', '평가 없음은 null로 보존합니다.')
  }
  if (value.measurement) {
    providerText(value.measurement.name, 'name')
    providerNumber(value.measurement.value, 'value')
    providerText(value.measurement.unit, 'unit')
  }
}
export function assertProviderApplicationRevision(value: ProviderApplicationRevision): void {
  assertEnterpriseRevision(value)
  assertEnterpriseScope(value)
  assertProviderApplicationFields(value)
  assertEnterpriseUuid(value.offeringId)
  assertEnterpriseUuid(value.offeringRevisionId)
  if ((value.evidence === null) !== (value.binding === null))
    throw new InvalidInputError('binding', '적용 참조와 사슬이 함께 있어야 합니다.')
  if (value.binding) {
    assertProviderBinding(value.binding)
    if (
      value.binding.role !== value.channel ||
      value.binding.evidenceRevisionId !== value.evidence?.evidenceRevisionId ||
      value.binding.applicabilityRevisionId !== value.evidence.applicabilityRevisionId
    )
      throw new InvalidInputError('binding', '적용 채널과 정확한 근거가 일치해야 합니다.')
  }
}
/** 미평가에는 기본 0점·최하 등급·자동 순위를 만들지 않습니다. */
export function providerRating(application: ProviderApplicationRevision | null) {
  const rating =
    application?.channel === 'public_assessment' &&
    !['unknown', 'not_applicable'].includes(application.status)
      ? application.assessment
      : null
  return rating === null
    ? { status: 'unknown' as const, score: null, grade: null, rank: null }
    : { status: 'assessed' as const, score: rating.score, grade: rating.grade, rank: null }
}
