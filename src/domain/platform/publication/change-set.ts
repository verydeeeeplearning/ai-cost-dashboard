import { PlatformDomainError } from '@/domain/platform/platform-error'

/**
 * 변경 세트의 상태다. 검증 결과는 개정에 기록하므로 검증을 마친 초안도 draft다. 내용을 바꾸면 새 개정을 만들고
 * draft로 돌아가며, 발행한 변경 세트는 더 바꾸지 않는다.
 */
export type ChangeSetStatus = 'draft' | 'in_review' | 'approved' | 'rejected' | 'published'

/** 제출에 필요한 개정의 검증 정보다. */
export interface SubmissionCheck {
  readonly status: ChangeSetStatus
  readonly revisionContentHash: string
  readonly validation: {
    readonly contentHash: string
    readonly headReleaseId: string | null
    readonly blockingCount: number
  } | null
  /** 제출 시점의 같은 범위 현재 릴리스다. */
  readonly currentHeadReleaseId: string | null
}

/** 새 개정을 추가할 수 있는지 확인한다. 발행한 변경 세트는 새 변경 세트로 다시 시작해야 한다. */
export function assertRevisable(status: ChangeSetStatus): void {
  if (status === 'published')
    throw new PlatformDomainError(
      'INVALID_CHANGE_SET_TRANSITION',
      '발행한 변경 세트는 바꿀 수 없다. 새 변경 세트를 만든다.',
    )
}

/** 요청이 기대한 개정이 현재 개정인지 확인한다. 다른 사용자가 먼저 바꿨으면 충돌이다. */
export function assertExpectedRevision(currentRevisionId: string | null, expected: string): void {
  if (currentRevisionId !== expected)
    throw new PlatformDomainError('REVISION_CONFLICT', '다른 사용자가 먼저 변경 세트를 바꿨다.')
}

/**
 * 제출할 수 있는지 확인한다. 초안만 제출할 수 있고, 현재 개정의 내용으로 검증했으며, 차단 문제가 없고, 검증한 뒤
 * 같은 범위의 현재 릴리스가 바뀌지 않아야 한다.
 */
export function assertSubmittable(check: SubmissionCheck): void {
  if (check.status !== 'draft')
    throw new PlatformDomainError(
      'INVALID_CHANGE_SET_TRANSITION',
      '초안 상태의 변경 세트만 검토를 요청할 수 있다.',
    )
  if (check.validation === null || check.validation.contentHash !== check.revisionContentHash)
    throw new PlatformDomainError('VALIDATION_REQUIRED', '현재 개정을 먼저 검증해야 한다.')
  if (check.validation.blockingCount > 0)
    throw new PlatformDomainError(
      'VALIDATION_BLOCKED',
      '발행을 막는 검증 문제를 먼저 해결해야 한다.',
    )
  if (check.validation.headReleaseId !== check.currentHeadReleaseId)
    throw new PlatformDomainError(
      'VALIDATION_STALE',
      '검증한 뒤 현재 가격 버전이 바뀌었다. 다시 검증한다.',
    )
}

/** 승인할 때 확인하는 경고의 식별자다. 전체 변경에 대한 경고는 논리 키 대신 별표를 사용한다. */
export function warningKeyOf(issue: {
  readonly code: string
  readonly logicalKey: string | null
}): string {
  return `${issue.code}:${issue.logicalKey ?? '*'}`
}

/** 승인에 필요한 개정·요청·작성자 정보다. */
export interface ApprovalCheck {
  readonly status: ChangeSetStatus
  readonly revision: {
    readonly contentHash: string
    readonly validationHash: string | null
    readonly blockingCount: number
    readonly warnings: readonly { readonly code: string; readonly logicalKey: string | null }[]
  }
  /** 승인자가 화면에서 본 내용·검증 해시와 확인한 경고다. */
  readonly request: {
    readonly contentHash: string
    readonly validationHash: string
    readonly acknowledgedWarnings: readonly string[]
  }
  readonly authorIds: readonly string[]
  readonly approverId: string
  /** 작성자와 승인자의 분리(D1)를 강제하는지다. 기본값은 강제하지 않음이다. */
  readonly requireSeparateApprover: boolean
}

/**
 * 승인할 수 있는지 확인한다. 검토 중이고, 승인자가 본 내용·검증 해시가 현재 개정과 같으며, 차단 문제가 없고, 모든
 * 경고를 확인해야 한다. 작성자 분리를 선택한 경우에만 작성자의 승인을 거부한다.
 */
export function assertApprovable(check: ApprovalCheck): void {
  if (check.status !== 'in_review')
    throw new PlatformDomainError(
      'INVALID_CHANGE_SET_TRANSITION',
      '검토 중인 변경 세트만 승인할 수 있다.',
    )
  if (
    check.request.contentHash !== check.revision.contentHash ||
    check.request.validationHash !== check.revision.validationHash
  )
    throw new PlatformDomainError(
      'REVISION_CONFLICT',
      '승인하려는 내용이 현재 개정과 다르다. 화면을 새로 고친다.',
    )
  if (check.revision.blockingCount > 0)
    throw new PlatformDomainError('VALIDATION_BLOCKED', '발행을 막는 검증 문제가 있다.')
  const acknowledged = new Set(check.request.acknowledgedWarnings)
  if (check.revision.warnings.some((warning) => !acknowledged.has(warningKeyOf(warning))))
    throw new PlatformDomainError(
      'WARNING_ACKNOWLEDGEMENT_REQUIRED',
      '모든 경고를 확인한 뒤 승인한다.',
    )
  if (check.requireSeparateApprover && check.authorIds.includes(check.approverId))
    throw new PlatformDomainError(
      'SEPARATE_APPROVER_REQUIRED',
      '작성자가 아닌 다른 사용자가 승인해야 한다.',
    )
}

/**
 * 반려할 수 있는지 확인한다. 검토 중이거나 승인한 변경 세트를 반려하며, 이미 반려한 변경 세트는 같은 결과로 보고
 * 감사 기록을 다시 남기지 않는다. 과거 승인·검증 기록은 삭제하지 않는다.
 */
export function assertRejectable(status: ChangeSetStatus): 'reject' | 'already_rejected' {
  if (status === 'rejected') return 'already_rejected'
  if (status === 'in_review' || status === 'approved') return 'reject'
  throw new PlatformDomainError(
    'INVALID_CHANGE_SET_TRANSITION',
    '검토 중이거나 승인한 변경 세트만 반려할 수 있다.',
  )
}
