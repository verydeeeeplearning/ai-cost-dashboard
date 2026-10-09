import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  ENTERPRISE_SOURCE_KINDS,
  assertEnterpriseScope,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  type EnterpriseScope,
  type EnterpriseSourceKind,
} from './context'
import {
  assertEnterpriseRevision,
  assertEnterpriseProvenance,
  type EnterpriseRevision,
  type EnterpriseProvenance,
} from './revision'
import type { EnterpriseCaptureSpec, EnterpriseSourceRightsRevision } from './source-rights'

export type EnterpriseEvidenceContext =
  { readonly scope: 'public' } | ({ readonly scope: 'organization' } & EnterpriseScope)
export function enterpriseEvidenceScopeKey(context: EnterpriseEvidenceContext): string {
  if (context.scope === 'public') return 'public'
  assertEnterpriseScope(context)
  return `org:${context.organizationId.toLowerCase()}:${context.dataMode}`
}
export function assertEvidenceContext(
  context: EnterpriseEvidenceContext,
  sourceKind?: EnterpriseSourceKind,
): void {
  if (context.scope !== 'public' && context.scope !== 'organization')
    throw new InvalidInputError('context', '공개 또는 조직 자료 범위가 필요합니다.')
  enterpriseEvidenceScopeKey(context)
  if (
    sourceKind !== undefined &&
    (!ENTERPRISE_SOURCE_KINDS.includes(sourceKind) ||
      (context.scope === 'public' &&
        ['organization_invoice', 'telemetry', 'labor_record', 'commercial_contract'].includes(
          sourceKind,
        )))
  )
    throw new InvalidInputError('sourceKind', '조직 원천 자료를 공개 기준으로 바꿀 수 없습니다.')
}
export function assertSameEvidenceContext(
  a: EnterpriseEvidenceContext,
  b: EnterpriseEvidenceContext,
): void {
  if (enterpriseEvidenceScopeKey(a) !== enterpriseEvidenceScopeKey(b))
    throw new InvalidInputError('context', '고정 내부 참조의 조직과 자료 모드가 같아야 합니다.')
}
export function assertEvidenceLocation(value: string): void {
  if (/^https:\/\/[^?#@\s]+$/.test(value) && value.length <= 2000) {
    const url = new URL(value)
    if (!url.hostname) throw new InvalidInputError('location', '원문 위치가 필요합니다.')
    return
  }
  if (/^(upload|document):[A-Za-z0-9._:-]{1,200}$/.test(value)) return
  throw new InvalidInputError(
    'location',
    '비밀 값이 없는 HTTPS 또는 불투명 문서 식별자가 필요합니다.',
  )
}
export interface EnterpriseSourceIdentity {
  readonly context: EnterpriseEvidenceContext
  readonly id: string
  readonly currentRevisionId: string | null
  readonly generation: number
  readonly createdAt: string
  readonly updatedAt: string
  readonly createdBy: string
}
export interface EnterpriseEvidenceSourceRevision extends EnterpriseRevision {
  readonly context: EnterpriseEvidenceContext
  readonly sourceKind: EnterpriseSourceKind
  readonly publisher: string
  readonly sourceLocation: string
  readonly accessMethod: 'link' | 'upload' | 'existing_catalog' | 'documented_api'
  readonly sourceUnit: string | null
  readonly sourceSchemaVersion: string
  readonly catalogSourceId: string | null
}
export interface EnterpriseEvidenceCaptureRevision extends EnterpriseRevision {
  readonly context: EnterpriseEvidenceContext
  readonly sourceRevisionId: string
  readonly rightsRevisionId: string
  readonly capture: EnterpriseCaptureSpec
  readonly storage:
    | { readonly kind: 'native' }
    | { readonly kind: 'catalog'; readonly evidenceId: string }
    | { readonly kind: 'none' }
}
export interface EnterpriseEvidenceRevision extends EnterpriseRevision {
  readonly context: EnterpriseEvidenceContext
  readonly sourceRevisionId: string
  readonly captureRevisionId: string
  readonly rightsRevisionId: string
  readonly provenance: EnterpriseProvenance
  readonly obtainedBy: 'measured' | 'sampled' | 'reported' | 'estimated' | 'unknown'
  readonly method: string | null
  readonly population: string | null
  readonly measurementBoundary: string | null
  readonly originalUnit: string | null
  readonly completeness: 'complete' | 'partial' | 'unknown'
  readonly missingScope: string | null
  readonly referenceRevisionId: string | null
}
export type EnterpriseApplicabilityTarget =
  | { readonly type: 'provider_offering'; readonly entityId: string; readonly revisionId: string }
  | { readonly type: 'business_service'; readonly entityId: string; readonly revisionId: string }
  | { readonly type: 'commercial_contract'; readonly entityId: string; readonly revisionId: string }
  | { readonly type: 'resource_pool'; readonly entityId: string; readonly revisionId: string }
  | { readonly type: 'catalog_reference'; readonly revisionId: string }
export interface EnterpriseApplicabilityRevision extends EnterpriseRevision {
  readonly context: EnterpriseEvidenceContext
  readonly evidenceContext: EnterpriseEvidenceContext
  readonly evidenceRevisionId: string
  readonly target: EnterpriseApplicabilityTarget
  readonly status: 'exact' | 'compatible' | 'approximate' | 'unknown' | 'not_applicable'
  readonly reviewedAs:
    'general_reference' | 'executed_customer_contract' | 'observed_resource_usage'
  readonly differences: readonly string[]
  readonly reason: string
  readonly reviewerId: string
  readonly reviewedAt: string
}
export interface EnterpriseSourceStateRevision extends EnterpriseRevision {
  readonly context: EnterpriseEvidenceContext
  readonly sourceRevisionId: string
  readonly state: 'unconfirmed' | 'available' | 'withdrawn' | 'access_restricted' | 'superseded'
  readonly replacementRevisionId: string | null
  readonly reasonCode: string
}
export interface EnterpriseSourceControl {
  readonly context: EnterpriseEvidenceContext
  readonly sourceRevisionId: string
  readonly currentRightsRevisionId: string | null
  readonly rightsGeneration: number
  readonly currentStateRevisionId: string | null
  readonly stateGeneration: number
  readonly state: EnterpriseSourceStateRevision['state']
}
export interface EnterpriseFixedEvidenceBinding {
  readonly source: EnterpriseEvidenceSourceRevision
  readonly evidence: EnterpriseEvidenceRevision
  readonly capture: EnterpriseEvidenceCaptureRevision
  readonly rights: EnterpriseSourceRightsRevision
  readonly applicability: EnterpriseApplicabilityRevision
}
const text = (value: string, field: string) => {
  if (typeof value !== 'string' || !value.trim() || value.length > 4000)
    throw new InvalidInputError(field, '값이 있는 4000자 이하 문자열이 필요합니다.')
}
export function assertEnterpriseEvidenceSourceRevision(
  value: EnterpriseEvidenceSourceRevision,
): void {
  assertEnterpriseRevision(value)
  assertEvidenceContext(value.context, value.sourceKind)
  text(value.publisher, 'publisher')
  assertEvidenceLocation(value.sourceLocation)
  text(value.sourceSchemaVersion, 'sourceSchemaVersion')
  if (value.sourceUnit !== null) text(value.sourceUnit, 'sourceUnit')
  if (value.catalogSourceId !== null) {
    assertEnterpriseUuid(value.catalogSourceId, 'catalogSourceId')
    if (value.context.scope !== 'public' || value.accessMethod !== 'existing_catalog')
      throw new InvalidInputError(
        'catalogSourceId',
        '기존 공개 수집 원문만 명시적 출처 연결로 재사용합니다.',
      )
  }
  if ((value.catalogSourceId !== null) !== (value.accessMethod === 'existing_catalog'))
    throw new InvalidInputError(
      'accessMethod',
      '기존 수집 출처에는 정확한 등록부 연결이 필요합니다.',
    )
}
export function assertEnterpriseEvidenceRevision(value: EnterpriseEvidenceRevision): void {
  assertEnterpriseRevision(value)
  assertEvidenceContext(value.context, value.provenance.sourceKind)
  assertEnterpriseProvenance(value.provenance)
  for (const key of ['sourceRevisionId', 'captureRevisionId', 'rightsRevisionId'] as const)
    assertEnterpriseUuid(value[key], key)
  if (value.referenceRevisionId !== null) {
    assertEnterpriseUuid(value.referenceRevisionId, 'referenceRevisionId')
    if (value.context.scope !== 'public')
      throw new InvalidInputError('referenceRevisionId', '기존 공개 발행 개정만 재사용합니다.')
  }
  if (
    value.obtainedBy === 'measured' &&
    (value.method === null || value.population === null || value.measurementBoundary === null)
  )
    throw new InvalidInputError('method', '측정에는 방법·대상·경계가 필요합니다.')
  if (value.completeness === 'partial' && value.missingScope === null)
    throw new InvalidInputError('missingScope', '부분 자료에는 미확인 범위가 필요합니다.')
  for (const key of [
    'method',
    'population',
    'measurementBoundary',
    'originalUnit',
    'missingScope',
  ] as const)
    if (value[key] !== null) text(value[key], key)
}
export function assertEnterpriseApplicabilityRevision(
  value: EnterpriseApplicabilityRevision,
): void {
  assertEnterpriseRevision(value)
  assertEvidenceContext(value.context)
  assertEvidenceContext(value.evidenceContext)
  assertEnterpriseUuid(value.evidenceRevisionId, 'evidenceRevisionId')
  assertEnterpriseUuid(value.target.revisionId, 'target.revisionId')
  assertEnterpriseUuid(value.reviewerId, 'reviewerId')
  assertEnterpriseTimestamp(value.reviewedAt, 'reviewedAt')
  text(value.reason, 'reason')
  value.differences.forEach((item) => text(item, 'differences'))
  if (value.evidenceContext.scope === 'organization')
    assertSameEvidenceContext(value.context, value.evidenceContext)
  if (value.context.scope === 'public' && value.target.type !== 'catalog_reference')
    throw new InvalidInputError('target', '조직 대상 적용 판단을 공개 자료로 저장할 수 없습니다.')
  if (value.target.type !== 'catalog_reference')
    assertEnterpriseUuid(value.target.entityId, 'target.entityId')
  if (
    value.reviewedAs === 'executed_customer_contract' &&
    (value.context.scope !== 'organization' ||
      value.context.dataMode !== 'customer' ||
      value.target.type !== 'commercial_contract' ||
      value.status !== 'exact')
  )
    throw new InvalidInputError(
      'reviewedAs',
      '체결 계약 검토에는 고객 공간의 정확한 계약 적용 판단이 필요합니다.',
    )
  if (
    value.reviewedAs === 'observed_resource_usage' &&
    (value.context.scope !== 'organization' ||
      value.context.dataMode !== 'customer' ||
      value.target.type !== 'resource_pool' ||
      value.status !== 'exact')
  )
    throw new InvalidInputError(
      'reviewedAs',
      '자원 관측 검토에는 고객 공간의 정확한 자원 적용 판단이 필요합니다.',
    )
}
