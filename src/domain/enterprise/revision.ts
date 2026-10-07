import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  ENTERPRISE_SOURCE_KINDS,
  assertEnterpriseScope,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  type EnterpriseScope,
  type EnterpriseSourceKind,
} from './context'

export { assertEnterpriseUuid, type EnterpriseSourceKind } from './context'

/** payload를 자유 JSON으로 저장하는 계약이 아니다. 자료군별 payload는 별도 타입으로 정의한다. */
export interface EnterpriseRevision {
  readonly id: string
  readonly entityId: string
  readonly revisionNo: number
  readonly parentRevisionId: string | null
  readonly schemaVersion: number
  readonly payloadHash: string
  readonly createdAt: string
  readonly createdBy: string
}

export interface EnterpriseRevisionRef {
  readonly entityId: string
  readonly revisionId: string
}

export interface EnterpriseProvenance {
  readonly sourceKind: EnterpriseSourceKind
  readonly syntheticDependency: boolean
}

export function assertEnterpriseRevisionRef(ref: EnterpriseRevisionRef): void {
  assertEnterpriseUuid(ref.entityId, 'entityId')
  assertEnterpriseUuid(ref.revisionId, 'revisionId')
  if (ref.entityId.toLowerCase() === ref.revisionId.toLowerCase()) {
    throw new InvalidInputError('revisionId', '영속 식별자와 개정 식별자는 달라야 한다.')
  }
}

export function assertEnterpriseRevision(revision: EnterpriseRevision): void {
  assertEnterpriseRevisionRef({ entityId: revision.entityId, revisionId: revision.id })
  for (const field of ['revisionNo', 'schemaVersion'] as const) {
    if (!Number.isSafeInteger(revision[field]) || revision[field] < 1) {
      throw new InvalidInputError(field, '개정 번호와 스키마 버전은 양의 안전한 정수여야 한다.')
    }
  }
  if (
    revision.revisionNo === 1
      ? revision.parentRevisionId !== null
      : revision.parentRevisionId === null
  ) {
    throw new InvalidInputError(
      'parentRevisionId',
      '첫 개정은 부모가 없고 후속 개정에는 부모 개정이 필요하다.',
    )
  }
  if (revision.parentRevisionId !== null) {
    assertEnterpriseUuid(revision.parentRevisionId, 'parentRevisionId')
    const parentId = revision.parentRevisionId.toLowerCase()
    if (parentId === revision.id.toLowerCase() || parentId === revision.entityId.toLowerCase()) {
      throw new InvalidInputError('parentRevisionId', '부모는 별도 개정의 식별자여야 한다.')
    }
  }
  if (typeof revision.payloadHash !== 'string' || !/^[a-f0-9]{64}$/.test(revision.payloadHash)) {
    throw new InvalidInputError('payloadHash', '개정 원문 해시는 소문자 SHA-256 형식이어야 한다.')
  }
  assertEnterpriseTimestamp(revision.createdAt, 'createdAt')
  assertEnterpriseUuid(revision.createdBy, 'createdBy')
}

export function assertEnterpriseProvenance(provenance: EnterpriseProvenance): void {
  if (!ENTERPRISE_SOURCE_KINDS.includes(provenance.sourceKind)) {
    throw new InvalidInputError('sourceKind', '자료의 원천 유형이 유효하지 않다.')
  }
  if (
    typeof provenance.syntheticDependency !== 'boolean' ||
    (provenance.sourceKind === 'synthetic_fixture' && !provenance.syntheticDependency)
  ) {
    throw new InvalidInputError(
      'syntheticDependency',
      '합성 자료와 합성 의존은 true로 기록해야 한다.',
    )
  }
}

/** 고객 공간의 새 합성 가정은 허용하되 다른 공간의 내부 개정을 의존으로 사용하지 않는다. */
export function deriveEnterpriseSyntheticDependency(
  scope: EnterpriseScope,
  dependencies: readonly (EnterpriseScope & EnterpriseProvenance)[],
): boolean {
  assertEnterpriseScope(scope)
  let syntheticDependency = false
  for (const dependency of dependencies) {
    assertSameEnterpriseScope(scope, dependency)
    assertEnterpriseProvenance(dependency)
    syntheticDependency ||= dependency.syntheticDependency
  }
  return syntheticDependency
}
