import { describe, expect, it } from 'vitest'
import { ApplicationError } from '@/application/errors'
import { fieldErrorsFromIssues, PlatformError } from '@/application/platform/platform-errors'
import { ERROR_RESPONSES } from '@/infrastructure/http/responses'

const expected: Readonly<Record<string, readonly [number, boolean]>> = {
  MALFORMED_REQUEST: [400, false],
  IDEMPOTENCY_KEY_REQUIRED: [400, false],
  WEBHOOK_SIGNATURE_INVALID: [400, false],
  UNAUTHENTICATED: [401, false],
  FORBIDDEN: [403, false],
  ORIGIN_MISMATCH: [403, false],
  INVITATION_EMAIL_MISMATCH: [403, false],
  NOT_FOUND: [404, false],
  RELEASE_NOT_FOUND: [404, false],
  RELEASE_WITHDRAWN: [409, false],
  CONTRACT_BASE_MISMATCH: [409, false],
  PRIVATE_REFERENCE_PUBLICATION_FORBIDDEN: [403, false],
  PUBLIC_LINK_NOT_FOUND: [404, false],
  ACCOUNT_NOT_READY: [409, true],
  REVISION_CONFLICT: [409, false],
  BASELINE_CONFLICT: [409, false],
  FX_POLICY_CONFLICT: [409, false],
  BILLING_IMPORT_CONFLICT: [409, false],
  BILLING_MAPPING_CONFLICT: [409, false],
  BILLING_CONNECTION_CONFLICT: [409, false],
  ACTUAL_SOURCE_OVERLAP: [409, false],
  ACTUALS_DATA_CHANGED: [409, false],
  ACTUALS_EXPORT_PRECONDITION_REQUIRED: [428, false],
  BILLING_SOURCE_UNAVAILABLE: [502, true],
  INVALID_BASELINE_TRANSITION: [409, false],
  PROJECT_ARCHIVED: [409, false],
  SCENARIO_ARCHIVED: [409, false],
  SCENARIO_NAME_TAKEN: [409, false],
  LAST_ADMIN_REQUIRED: [409, false],
  ALREADY_MEMBER: [409, false],
  INVITATION_EXISTS: [409, false],
  INVITATION_EXPIRED: [409, false],
  INVITATION_NOT_PENDING: [409, false],
  IDEMPOTENCY_KEY_REUSED: [409, false],
  IDEMPOTENCY_KEY_IN_PROGRESS: [409, true],
  PAYLOAD_TOO_LARGE: [413, false],
  UNSUPPORTED_MEDIA_TYPE: [415, false],
  VALIDATION_FAILED: [422, false],
  MODEL_UNRESOLVED: [422, false],
  MODEL_AMBIGUOUS: [422, false],
  INVALID_SCENARIO: [422, false],
  UNSUPPORTED_SCHEMA_VERSION: [422, false],
  RUN_INCOMPLETE: [422, false],
  RUN_FAILED: [422, false],
  ENGINE_VERSION_UNAVAILABLE: [422, false],
  QUOTA_EXCEEDED: [429, false],
  INTEGRITY_VIOLATION: [500, false],
  INTERNAL_ERROR: [500, false],
  PLATFORM_NOT_CONFIGURED: [503, false],
  STORAGE_UNAVAILABLE: [503, true],
  EVIDENCE_UNAVAILABLE: [503, true],
  INVALID_IMPORT: [422, false],
  INVALID_CHANGE_SET_TRANSITION: [409, false],
  VALIDATION_REQUIRED: [409, false],
  VALIDATION_BLOCKED: [422, false],
  VALIDATION_STALE: [409, false],
  WARNING_ACKNOWLEDGEMENT_REQUIRED: [422, false],
  SEPARATE_APPROVER_REQUIRED: [403, false],
  BASE_RELEASE_CHANGED: [409, false],
  APPROVAL_REVOKED: [409, false],
  IDENTITY_PROVIDER_UNAVAILABLE: [503, true],
  INGESTION_RUN_IN_PROGRESS: [409, true],
  INGESTION_NOT_RESUMABLE: [409, false],
  SERVICE_BINDING_AMBIGUOUS: [422, false],
  DATA_MODE_MISMATCH: [422, false],
  COMPARISON_SCOPE_MISMATCH: [422, false],
  SOURCE_EVENT_DOUBLE_COUNT: [422, false],
  RESOURCE_UNIT_MISMATCH: [422, false],
  CONTRACT_TERMS_INCOMPLETE: [422, false],
  DEPENDENCY_CYCLE: [422, false],
  PORTFOLIO_CONSTRAINT_VIOLATED: [422, false],
  STALE_REVISION: [409, false],
  FINGERPRINT_CHANGED: [409, false],
  EVIDENCE_ACCESS_REVOKED: [403, false],
}

describe('플랫폼 오류 코드', () => {
  it('API 명세의 모든 오류 코드가 HTTP 상태와 재시도 가능 여부를 가진다', () => {
    expect(Object.keys(ERROR_RESPONSES).sort()).toEqual(Object.keys(expected).sort())
    for (const [code, [status, retryable]] of Object.entries(expected)) {
      expect(ERROR_RESPONSES[code as keyof typeof ERROR_RESPONSES]).toMatchObject({
        status,
        retryable,
      })
    }
  })

  it('2A의 FieldIssue를 플랫폼 오류의 fieldErrors로 복사한다', () => {
    const source = new ApplicationError('INVALID_SCENARIO', '시나리오 입력이 올바르지 않다.', [
      { path: 'workloads.0.name', code: 'REQUIRED', message: '이름을 입력해야 한다.' },
    ])
    const converted = fieldErrorsFromIssues(source.issues)
    expect(
      new PlatformError('INVALID_SCENARIO', source.message, { fieldErrors: converted }).fieldErrors,
    ).toEqual(source.issues)
    expect(converted).not.toBe(source.issues)
  })

  it('실패한 실행의 보고서 요청에는 409 상태를 지정할 수 있다', () => {
    expect(new PlatformError('RUN_FAILED', undefined, { status: 409 }).status).toBe(409)
  })
})
