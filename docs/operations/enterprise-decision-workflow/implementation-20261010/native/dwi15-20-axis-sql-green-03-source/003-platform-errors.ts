import type { FieldIssue } from '@/application/errors'

/**
 * 플랫폼 API가 반환하는 오류 코드다. 2A의 ApplicationErrorCode 중 INVALID_SCENARIO,
 * SCENARIO_NAME_TAKEN, STORAGE_UNAVAILABLE, RELEASE_NOT_FOUND를 같은 이름으로 재사용한다.
 * REFERENCE_DATA_CONFLICT 등 적재 전용 코드와 계산 실행 기록의 실패 코드는 HTTP 오류가 아니다.
 */
export type PlatformErrorCode =
  | 'MALFORMED_REQUEST'
  | 'IDEMPOTENCY_KEY_REQUIRED'
  | 'WEBHOOK_SIGNATURE_INVALID'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'ORIGIN_MISMATCH'
  | 'INVITATION_EMAIL_MISMATCH'
  | 'NOT_FOUND'
  | 'PUBLIC_LINK_NOT_FOUND'
  | 'ACCOUNT_NOT_READY'
  | 'REVISION_CONFLICT'
  | 'BASELINE_CONFLICT'
  | 'FX_POLICY_CONFLICT'
  | 'BILLING_IMPORT_CONFLICT'
  | 'BILLING_MAPPING_CONFLICT'
  | 'BILLING_CONNECTION_CONFLICT'
  | 'ACTUAL_SOURCE_OVERLAP'
  | 'ACTUALS_DATA_CHANGED'
  | 'ACTUALS_EXPORT_PRECONDITION_REQUIRED'
  | 'BILLING_SOURCE_UNAVAILABLE'
  | 'INVALID_BASELINE_TRANSITION'
  | 'PROJECT_ARCHIVED'
  | 'SCENARIO_ARCHIVED'
  | 'SCENARIO_NAME_TAKEN'
  | 'LAST_ADMIN_REQUIRED'
  | 'ALREADY_MEMBER'
  | 'INVITATION_EXISTS'
  | 'INVITATION_EXPIRED'
  | 'INVITATION_NOT_PENDING'
  | 'IDEMPOTENCY_KEY_REUSED'
  | 'IDEMPOTENCY_KEY_IN_PROGRESS'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'VALIDATION_FAILED'
  | 'MODEL_UNRESOLVED'
  | 'MODEL_AMBIGUOUS'
  | 'INVALID_SCENARIO'
  | 'UNSUPPORTED_SCHEMA_VERSION'
  | 'RUN_INCOMPLETE'
  | 'RUN_FAILED'
  | 'ENGINE_VERSION_UNAVAILABLE'
  | 'QUOTA_EXCEEDED'
  | 'INTERNAL_ERROR'
  | 'PLATFORM_NOT_CONFIGURED'
  | 'STORAGE_UNAVAILABLE'
  | 'EVIDENCE_UNAVAILABLE'
  | 'INVALID_IMPORT'
  | 'INVALID_CHANGE_SET_TRANSITION'
  | 'VALIDATION_REQUIRED'
  | 'VALIDATION_BLOCKED'
  | 'VALIDATION_STALE'
  | 'WARNING_ACKNOWLEDGEMENT_REQUIRED'
  | 'SEPARATE_APPROVER_REQUIRED'
  | 'BASE_RELEASE_CHANGED'
  | 'APPROVAL_REVOKED'
  | 'INTEGRITY_VIOLATION'
  | 'RELEASE_NOT_FOUND'
  | 'RELEASE_WITHDRAWN'
  | 'CONTRACT_BASE_MISMATCH'
  | 'PRIVATE_REFERENCE_PUBLICATION_FORBIDDEN'
  | 'IDENTITY_PROVIDER_UNAVAILABLE'
  | 'INGESTION_RUN_IN_PROGRESS'
  | 'INGESTION_NOT_RESUMABLE'
  | 'SERVICE_BINDING_AMBIGUOUS'
  | 'DATA_MODE_MISMATCH'
  | 'COMPARISON_SCOPE_MISMATCH'
  | 'SOURCE_EVENT_DOUBLE_COUNT'
  | 'RESOURCE_UNIT_MISMATCH'
  | 'CONTRACT_TERMS_INCOMPLETE'
  | 'DEPENDENCY_CYCLE'
  | 'PORTFOLIO_CONSTRAINT_VIOLATED'
  | 'STALE_REVISION'
  | 'FINGERPRINT_CHANGED'
  | 'EVIDENCE_ACCESS_REVOKED'

export interface PlatformErrorOptions {
  /** 입력 항목별 오류다. 응답 본문의 fieldErrors가 된다. */
  readonly fieldErrors?: readonly FieldIssue[]
  /** 화면이 다음 동작을 제안하는 데 필요한 값이다. 예를 들어 충돌 응답의 최신 상태다. */
  readonly details?: Readonly<Record<string, unknown>>
  /** RUN_FAILED의 보고서와 파일 응답은 409를 사용한다. */
  readonly status?: 409
}

/** 2A의 입력 오류 항목을 플랫폼 오류 본문의 별도 배열로 복사한다. */
export function fieldErrorsFromIssues(issues: readonly FieldIssue[]): readonly FieldIssue[] {
  return Object.freeze(issues.map((issue) => Object.freeze({ ...issue })))
}

/**
 * 유스케이스와 공통 처리 함수가 발생시키는 플랫폼 오류다. 메시지를 지정하지 않으면, 공통 처리 함수가 코드의 기본 문구를
 * 사용한다. 메시지는 한국어 평서문이어야 하고, 비밀 값, SQL, 스택 추적을 포함하면 안 된다.
 */
export class PlatformError extends Error {
  readonly code: PlatformErrorCode
  readonly publicMessage: string | null
  readonly fieldErrors: readonly FieldIssue[]
  readonly details: Readonly<Record<string, unknown>> | null
  readonly status: 409 | null

  constructor(code: PlatformErrorCode, message?: string, options: PlatformErrorOptions = {}) {
    super(message ?? code)
    this.name = 'PlatformError'
    this.code = code
    this.publicMessage = message ?? null
    this.fieldErrors = fieldErrorsFromIssues(options.fieldErrors ?? [])
    this.details = options.details === undefined ? null : Object.freeze({ ...options.details })
    this.status = options.status ?? null
  }
}
