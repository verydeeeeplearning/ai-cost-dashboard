/** 플랫폼 도메인 규칙이 거부한 동작의 API 오류 코드다. */
export type PlatformDomainErrorCode =
  | 'VALIDATION_FAILED'
  | 'LAST_ADMIN_REQUIRED'
  | 'INVITATION_EXPIRED'
  | 'INVITATION_EMAIL_MISMATCH'
  | 'INVITATION_NOT_PENDING'
  | 'INVITATION_EXISTS'
  | 'ALREADY_MEMBER'
  | 'PROJECT_ARCHIVED'
  | 'SCENARIO_ARCHIVED'
  | 'SCENARIO_NAME_TAKEN'
  | 'REVISION_CONFLICT'
  | 'NOT_FOUND'
  | 'RUN_FAILED'
  | 'RUN_INCOMPLETE'
  | 'INVALID_BASELINE_TRANSITION'
  | 'MODEL_UNRESOLVED'
  | 'MODEL_AMBIGUOUS'
  | 'INVALID_CHANGE_SET_TRANSITION'
  | 'VALIDATION_REQUIRED'
  | 'VALIDATION_BLOCKED'
  | 'VALIDATION_STALE'
  | 'WARNING_ACKNOWLEDGEMENT_REQUIRED'
  | 'SEPARATE_APPROVER_REQUIRED'
  | 'BASE_RELEASE_CHANGED'
  | 'APPROVAL_REVOKED'

export class PlatformDomainError extends Error {
  readonly code: PlatformDomainErrorCode

  constructor(code: PlatformDomainErrorCode, message: string) {
    super(message)
    this.name = 'PlatformDomainError'
    this.code = code
  }
}
