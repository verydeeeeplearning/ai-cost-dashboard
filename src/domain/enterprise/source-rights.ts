import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  ENTERPRISE_SOURCE_KINDS,
  assertEnterpriseTimestamp,
  type EnterpriseSourceKind,
} from './context'
import { assertEnterpriseRevision, type EnterpriseRevision } from './revision'

export const ENTERPRISE_SOURCE_USES = [
  'read',
  'store',
  'process',
  'internal_report',
  'external_report',
  'redistribute',
] as const
export type EnterpriseSourceUse = (typeof ENTERPRISE_SOURCE_USES)[number]
export type EnterpriseSourcePermissionState = 'allowed' | 'denied' | 'unconfirmed'
export type EnterpriseSourcePermissions = Readonly<
  Record<EnterpriseSourceUse, EnterpriseSourcePermissionState>
>

/** 권리 개정의 확인 사실과 용도별 허락을 고정합니다. 무료 열람은 다른 이용권을 뜻하지 않습니다. */
export interface EnterpriseSourceRightsRevision extends EnterpriseRevision {
  readonly sourceKind: EnterpriseSourceKind
  readonly sourceRevisionId: string
  readonly checkedAt: string | null
  readonly evidenceLocation: string | null
  readonly permissions: EnterpriseSourcePermissions
  readonly validFrom: string | null
  readonly validUntil: string | null
  readonly attribution: string | null
  readonly restrictions: readonly string[]
}

function assertText(value: string, field: string): void {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 4000) {
    throw new InvalidInputError(field, '값이 있는 4000자 이하 문자열이 필요합니다.')
  }
}

export function assertEnterpriseSourceRightsRevision(rights: EnterpriseSourceRightsRevision): void {
  assertEnterpriseRevision(rights)
  if (!ENTERPRISE_SOURCE_KINDS.includes(rights.sourceKind)) {
    throw new InvalidInputError('sourceKind', '권리 개정의 원천 유형이 유효하지 않습니다.')
  }
  if (
    typeof rights.sourceRevisionId !== 'string' ||
    !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(rights.sourceRevisionId) ||
    /^(latest|current|head)$/i.test(rights.sourceRevisionId)
  ) {
    throw new InvalidInputError(
      'sourceRevisionId',
      '권리는 정확한 고정 출처 개정에 연결해야 합니다.',
    )
  }
  for (const use of ENTERPRISE_SOURCE_USES) {
    if (!['allowed', 'denied', 'unconfirmed'].includes(rights.permissions[use])) {
      throw new InvalidInputError(
        `permissions.${use}`,
        '이용 조건은 허용·거부·미확인 상태여야 합니다.',
      )
    }
  }
  if (rights.checkedAt !== null) assertEnterpriseTimestamp(rights.checkedAt, 'checkedAt')
  if (rights.evidenceLocation !== null) assertText(rights.evidenceLocation, 'evidenceLocation')
  if (
    ENTERPRISE_SOURCE_USES.some((use) => rights.permissions[use] !== 'unconfirmed') &&
    (rights.checkedAt === null || rights.evidenceLocation === null)
  ) {
    throw new InvalidInputError('checkedAt', '확인한 권리에는 확인 시각과 근거 위치가 필요합니다.')
  }
  if (rights.validFrom !== null) assertEnterpriseTimestamp(rights.validFrom, 'validFrom')
  if (rights.validUntil !== null) assertEnterpriseTimestamp(rights.validUntil, 'validUntil')
  if (
    rights.validFrom !== null &&
    rights.validUntil !== null &&
    Date.parse(rights.validUntil) <= Date.parse(rights.validFrom)
  ) {
    throw new InvalidInputError('validUntil', '권리 효력의 종료는 시작보다 뒤여야 합니다.')
  }
  if (rights.attribution !== null) assertText(rights.attribution, 'attribution')
  for (const restriction of rights.restrictions) assertText(restriction, 'restrictions')
}

export type EnterpriseSourceUseRestriction =
  'denied' | 'unconfirmed' | 'not_checked' | 'not_effective' | 'expired'
export type EnterpriseSourceUseDecision =
  | { readonly allowed: true; readonly reason: null }
  | { readonly allowed: false; readonly reason: EnterpriseSourceUseRestriction }

export function decideEnterpriseSourceUse(
  rights: EnterpriseSourceRightsRevision,
  use: EnterpriseSourceUse,
  at: string,
): EnterpriseSourceUseDecision {
  assertEnterpriseSourceRightsRevision(rights)
  assertEnterpriseTimestamp(at, 'at')
  if (!ENTERPRISE_SOURCE_USES.includes(use)) {
    throw new InvalidInputError('use', '정의한 자료 이용 용도가 필요합니다.')
  }
  const state = rights.permissions[use]
  if (state !== 'allowed') return { allowed: false, reason: state }
  const time = Date.parse(at)
  if (rights.validFrom !== null && time < Date.parse(rights.validFrom)) {
    return { allowed: false, reason: 'not_effective' }
  }
  if (rights.validUntil !== null && time >= Date.parse(rights.validUntil)) {
    return { allowed: false, reason: 'expired' }
  }
  if (rights.checkedAt === null || time < Date.parse(rights.checkedAt)) {
    return { allowed: false, reason: 'not_checked' }
  }
  return { allowed: true, reason: null }
}

/** 신규 공개 발행의 기본 용도입니다. 고객 내부 확정과 공개 발행은 별도 동작입니다. */
export function assertEnterpriseSourcePublication(
  rights: EnterpriseSourceRightsRevision,
  at: string,
): void {
  for (const use of ['read', 'store', 'process', 'external_report', 'redistribute'] as const) {
    if (!decideEnterpriseSourceUse(rights, use, at).allowed) {
      throw new InvalidInputError(
        `permissions.${use}`,
        '신규 발행에 필요한 이용 조건을 확인해야 합니다.',
      )
    }
  }
}

export type EnterpriseCaptureSpec =
  | {
      readonly mode: 'link_only'
      readonly sourceLocation: string
      readonly bodyStored: false
      readonly rawBytesHash: null
      readonly capturedAt: string | null
    }
  | {
      readonly mode: 'stored'
      readonly sourceLocation: string
      readonly storageLocation: string
      readonly bodyStored: true
      readonly rawBytesHash: string
      readonly capturedAt: string
      readonly mimeType: string
      readonly encoding: string | null
      readonly byteLength: number
    }

export interface EnterpriseObservedRawBytes {
  readonly hash: string
  readonly byteLength: number
}

/** 실제 원문 바이트의 해시 계산과 저장 사실 확인은 I/O 어댑터가 수행합니다. 정규화 해시는 별도입니다. */
export function assertEnterpriseCaptureSpec(
  capture: EnterpriseCaptureSpec,
  observedRawBytes: EnterpriseObservedRawBytes | null = null,
): void {
  assertText(capture.sourceLocation, 'sourceLocation')
  if (capture.capturedAt !== null) assertEnterpriseTimestamp(capture.capturedAt, 'capturedAt')
  if (capture.mode === 'link_only') {
    if (
      capture.bodyStored !== false ||
      capture.rawBytesHash !== null ||
      observedRawBytes !== null ||
      'storageLocation' in capture
    ) {
      throw new InvalidInputError(
        'rawBytesHash',
        '링크만 기록한 원문에는 보존 본문·위치·원문 해시가 없어야 합니다.',
      )
    }
    return
  }
  if (capture.mode !== 'stored')
    throw new InvalidInputError('mode', '캡처 방식이 유효하지 않습니다.')
  if (capture.bodyStored !== true || capture.capturedAt === null || observedRawBytes === null) {
    throw new InvalidInputError(
      'bodyStored',
      '저장 원문에는 실제 바이트의 확인과 조회 시각이 필요합니다.',
    )
  }
  assertText(capture.storageLocation, 'storageLocation')
  assertText(capture.mimeType, 'mimeType')
  if (capture.encoding !== null) assertText(capture.encoding, 'encoding')
  if (
    !/^[a-f0-9]{64}$/.test(capture.rawBytesHash) ||
    capture.rawBytesHash !== observedRawBytes.hash
  ) {
    throw new InvalidInputError(
      'rawBytesHash',
      '원문 해시는 실제 원문 바이트의 SHA-256과 같아야 합니다.',
    )
  }
  if (
    !Number.isSafeInteger(capture.byteLength) ||
    capture.byteLength < 0 ||
    capture.byteLength !== observedRawBytes.byteLength
  ) {
    throw new InvalidInputError(
      'byteLength',
      '원문 크기는 확인한 실제 바이트 길이와 같아야 합니다.',
    )
  }
}

/** 저장 전에 열람·보존 권리를 확인합니다. 링크 참고는 원문을 열람·보존했다고 주장하지 않습니다. */
export function assertEnterpriseSourceCapture(
  rights: EnterpriseSourceRightsRevision,
  capture: EnterpriseCaptureSpec,
  at: string,
  observedRawBytes: EnterpriseObservedRawBytes | null = null,
): void {
  assertEnterpriseSourceRightsRevision(rights)
  assertEnterpriseTimestamp(at, 'at')
  if (capture.mode === 'stored') {
    for (const use of ['read', 'store'] as const) {
      if (!decideEnterpriseSourceUse(rights, use, at).allowed) {
        throw new InvalidInputError(
          `permissions.${use}`,
          '원문 열람과 저장에 필요한 이용 조건을 확인해야 합니다.',
        )
      }
    }
  }
  assertEnterpriseCaptureSpec(capture, observedRawBytes)
}

/** 과거 값·해시는 입력받거나 변경하지 않고 현재 이용 제한만 별도로 판단합니다. */
export function assessEnterpriseCurrentEvidenceUse(
  rights: EnterpriseSourceRightsRevision,
  use: EnterpriseSourceUse,
  at: string,
  current: { readonly withdrawn: boolean; readonly accessAllowed: boolean },
): {
  readonly allowed: boolean
  readonly rightsDecision: EnterpriseSourceUseDecision
  readonly constraints: readonly (
    'withdrawn' | 'access_restricted' | EnterpriseSourceUseRestriction
  )[]
} {
  const rightsDecision = decideEnterpriseSourceUse(rights, use, at)
  const constraints: ('withdrawn' | 'access_restricted' | EnterpriseSourceUseRestriction)[] = []
  if (current.withdrawn) constraints.push('withdrawn')
  if (!current.accessAllowed) constraints.push('access_restricted')
  if (!rightsDecision.allowed) constraints.push(rightsDecision.reason)
  return Object.freeze({
    allowed: constraints.length === 0,
    rightsDecision,
    constraints: Object.freeze(constraints),
  })
}
