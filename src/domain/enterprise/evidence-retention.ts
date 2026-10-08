import type { EnterpriseScope } from './context'
import { assertEnterpriseScope, assertEnterpriseTimestamp, assertEnterpriseUuid } from './context'
import { InvalidInputError } from '@/domain/errors/domain-error'

export interface EvidenceRetentionPolicy extends EnterpriseScope {
  readonly format: 'ai-cost-dashboard/evidence-retention-policy'
  readonly version: 1
  readonly id: string
  readonly captureRevisionId: string
  readonly captureHash: string
  readonly blobId: string
  readonly rawBytesHash: string
  readonly byteLength: number
  readonly revisionNo: number
  readonly parentRevisionId: string | null
  readonly expiresAt: string
  readonly hold: boolean
  readonly reasonCode: string
  readonly createdAt: string
  readonly createdBy: string
  readonly payloadHash: string
}
export interface EvidenceRawExpiry extends EnterpriseScope {
  readonly format: 'ai-cost-dashboard/evidence-raw-expiry'
  readonly version: 1
  readonly id: string
  readonly blobId: string
  readonly rawBytesHash: string
  readonly byteLength: number
  readonly occurredAt: string
  readonly createdBy: string
  readonly captures: readonly {
    readonly captureRevisionId: string
    readonly captureHash: string
    readonly policyRevisionId: string
    readonly policyHash: string
  }[]
  readonly payloadHash: string
}
const hash = (value: string) => {
  if (!/^[a-f0-9]{64}$/.test(value))
    throw new InvalidInputError('hash', '고정 SHA-256이 필요합니다.')
}
export function assertEvidenceRetentionPolicy(value: EvidenceRetentionPolicy): void {
  assertEnterpriseScope(value)
  for (const key of ['id', 'captureRevisionId', 'blobId', 'createdBy'] as const)
    assertEnterpriseUuid(value[key], key)
  if (value.parentRevisionId !== null)
    assertEnterpriseUuid(value.parentRevisionId, 'parentRevisionId')
  for (const key of ['payloadHash', 'captureHash', 'rawBytesHash'] as const) hash(value[key])
  assertEnterpriseTimestamp(value.createdAt, 'createdAt')
  assertEnterpriseTimestamp(value.expiresAt, 'expiresAt')
  if (
    !Number.isSafeInteger(value.revisionNo) ||
    value.revisionNo < 1 ||
    (value.revisionNo === 1) !== (value.parentRevisionId === null) ||
    !Number.isSafeInteger(value.byteLength) ||
    value.byteLength < 0 ||
    value.byteLength > 5242880 ||
    !/^[A-Z][A-Z0-9_]{0,99}$/.test(value.reasonCode)
  )
    throw new InvalidInputError('policy', '보존 개정·원문 크기·사유가 유효하지 않습니다.')
}
export function assertEvidenceRawExpiry(value: EvidenceRawExpiry): void {
  assertEnterpriseScope(value)
  for (const key of ['id', 'blobId', 'createdBy'] as const) assertEnterpriseUuid(value[key], key)
  hash(value.rawBytesHash)
  hash(value.payloadHash)
  assertEnterpriseTimestamp(value.occurredAt, 'occurredAt')
  if (
    !Number.isSafeInteger(value.byteLength) ||
    value.byteLength < 0 ||
    value.byteLength > 5242880 ||
    value.captures.length < 1 ||
    value.captures.length > 1000
  )
    throw new InvalidInputError('expiry', '보존 만료는 고정 원문과 전체 capture에 연결해야 합니다.')
  let previous = ''
  for (const ref of value.captures) {
    assertEnterpriseUuid(ref.captureRevisionId, 'captureRevisionId')
    assertEnterpriseUuid(ref.policyRevisionId, 'policyRevisionId')
    hash(ref.captureHash)
    hash(ref.policyHash)
    if (ref.captureRevisionId <= previous)
      throw new InvalidInputError('captures', '중복 없는 정렬된 capture manifest가 필요합니다.')
    previous = ref.captureRevisionId
  }
}
