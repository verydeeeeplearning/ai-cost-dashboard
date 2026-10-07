import type { FieldIssue } from '@/application/errors'
import type { PlatformErrorCode } from '@/application/platform/platform-errors'

/** 오류 코드별 HTTP 상태, 재시도 가능 여부, 기본 문구다(2B 계획 API 명세의 오류 코드 표). */
export const ERROR_RESPONSES: Readonly<
  Record<
    PlatformErrorCode,
    { readonly status: number; readonly retryable: boolean; readonly message: string }
  >
> = Object.freeze({
  SERVICE_BINDING_AMBIGUOUS: {
    status: 422,
    retryable: false,
    message: '업무 대응 범위가 중복됩니다. 기간이나 명시적 분할을 확인합니다.',
  },
  DATA_MODE_MISMATCH: {
    status: 422,
    retryable: false,
    message: '다른 자료 모드의 내부 개정을 참조할 수 없습니다.',
  },
  COMPARISON_SCOPE_MISMATCH: {
    status: 422,
    retryable: false,
    message: '비교할 업무·기간·품질·단위의 범위를 확인해야 합니다.',
  },
  SOURCE_EVENT_DOUBLE_COUNT: {
    status: 422,
    retryable: false,
    message: '같은 원천 비용이나 편익이 중복 반영되었습니다.',
  },
  RESOURCE_UNIT_MISMATCH: {
    status: 422,
    retryable: false,
    message: '공유 자원의 수요·용량 단위와 기간이 일치하지 않습니다.',
  },
  CONTRACT_TERMS_INCOMPLETE: {
    status: 422,
    retryable: false,
    message: '의무 계산에 필요한 계약 조건을 확인해야 합니다.',
  },
  DEPENDENCY_CYCLE: {
    status: 422,
    retryable: false,
    message: '실행 또는 투자 선행 관계에 순환 참조가 있습니다.',
  },
  PORTFOLIO_CONSTRAINT_VIOLATED: {
    status: 422,
    retryable: false,
    message: '선택 조합이 기간별 투자 제약을 초과합니다.',
  },
  STALE_REVISION: {
    status: 409,
    retryable: false,
    message: '다른 사용자가 현재 개정을 변경했습니다. 새 상태를 확인합니다.',
  },
  FINGERPRINT_CHANGED: {
    status: 409,
    retryable: false,
    message: '화면에서 확인한 실행과 요청 대상이 다릅니다. 고정 실행을 다시 선택합니다.',
  },
  EVIDENCE_ACCESS_REVOKED: {
    status: 403,
    retryable: false,
    message: '참조 자료를 현재 이용할 수 없습니다. 허용된 범위를 다시 확인합니다.',
  },
  MALFORMED_REQUEST: {
    status: 400,
    retryable: false,
    message: '요청 형식이 올바르지 않다. 페이지를 새로 고친 뒤 다시 시도한다.',
  },
  IDEMPOTENCY_KEY_REQUIRED: {
    status: 400,
    retryable: false,
    message: '요청을 처리하지 못했다. 페이지를 새로 고친 뒤 다시 시도한다.',
  },
  WEBHOOK_SIGNATURE_INVALID: {
    status: 400,
    retryable: false,
    message: '웹훅 서명이 올바르지 않다.',
  },
  UNAUTHENTICATED: { status: 401, retryable: false, message: '로그인한 뒤 다시 시도한다.' },
  FORBIDDEN: {
    status: 403,
    retryable: false,
    message: '요청한 작업에 필요한 권한이 없다. 조직 관리자에게 역할을 요청한다.',
  },
  ORIGIN_MISMATCH: {
    status: 403,
    retryable: false,
    message: '다른 사이트에서 보낸 요청이라 처리하지 않았다.',
  },
  INVITATION_EMAIL_MISMATCH: {
    status: 403,
    retryable: false,
    message: '초대받은 이메일 주소로 로그인한 뒤 수락한다.',
  },
  NOT_FOUND: {
    status: 404,
    retryable: false,
    message: '대상을 찾을 수 없다. 삭제되었거나 접근 권한이 없는 대상일 수 있다.',
  },
  PUBLIC_LINK_NOT_FOUND: {
    status: 404,
    retryable: false,
    message: '링크를 열 수 없다. 링크가 폐기되었거나 주소가 잘못되었다.',
  },
  ACCOUNT_NOT_READY: {
    status: 409,
    retryable: true,
    message: '계정을 준비하는 중이다. 잠시 뒤 다시 시도한다.',
  },
  REVISION_CONFLICT: {
    status: 409,
    retryable: false,
    message: '다른 사용자가 먼저 개정본을 저장했다.',
  },
  BASELINE_CONFLICT: {
    status: 409,
    retryable: false,
    message: '다른 사용자가 승인 예산을 먼저 변경했다.',
  },
  FX_POLICY_CONFLICT: {
    status: 409,
    retryable: false,
    message: '다른 사용자가 조직 기본 환율을 먼저 변경했다.',
  },
  BILLING_IMPORT_CONFLICT: {
    status: 409,
    retryable: false,
    message: '실적 배치의 상태나 같은 기간의 현재 실적이 바뀌었다.',
  },
  BILLING_MAPPING_CONFLICT: {
    status: 409,
    retryable: false,
    message: '다른 사용자가 실적 매핑을 먼저 변경했다.',
  },
  BILLING_CONNECTION_CONFLICT: {
    status: 409,
    retryable: false,
    message: '다른 사용자가 청구 연결을 먼저 변경했다.',
  },
  BILLING_SOURCE_UNAVAILABLE: {
    status: 502,
    retryable: true,
    message: '공급업체 비용 API에서 자료를 읽지 못했다.',
  },
  ACTUAL_SOURCE_OVERLAP: {
    status: 409,
    retryable: false,
    message: '같은 기간의 실적이 이미 있다. 대체할 자료를 지정한다.',
  },
  ACTUALS_DATA_CHANGED: {
    status: 409,
    retryable: false,
    message: '실적 자료가 바뀌었다. 새 결과를 조회·확인한 뒤 다시 내려받는다.',
  },
  ACTUALS_EXPORT_PRECONDITION_REQUIRED: {
    status: 428,
    retryable: false,
    message: '화면에서 확인한 실적 자료의 지문이 필요하다. 실적 화면을 조회한 뒤 내려받는다.',
  },
  INVALID_BASELINE_TRANSITION: {
    status: 409,
    retryable: false,
    message: '이미 대체되었거나 철회한 승인 예산이다.',
  },
  PROJECT_ARCHIVED: {
    status: 409,
    retryable: false,
    message: '보관한 프로젝트다. 보관을 해제한 뒤 저장한다.',
  },
  SCENARIO_ARCHIVED: {
    status: 409,
    retryable: false,
    message: '보관한 시나리오다. 보관을 해제하거나 새 시나리오로 저장한다.',
  },
  SCENARIO_NAME_TAKEN: {
    status: 409,
    retryable: false,
    message: '같은 이름의 시나리오가 프로젝트에 있다.',
  },
  LAST_ADMIN_REQUIRED: {
    status: 409,
    retryable: false,
    message: '조직에는 관리자가 1명 이상 있어야 한다.',
  },
  ALREADY_MEMBER: { status: 409, retryable: false, message: '이미 조직의 구성원이다.' },
  INVITATION_EXISTS: {
    status: 409,
    retryable: false,
    message: '같은 이메일로 보낸 대기 중인 초대가 있다.',
  },
  INVITATION_EXPIRED: {
    status: 409,
    retryable: false,
    message: '만료된 초대다. 조직 관리자에게 다시 초대를 요청한다.',
  },
  INVITATION_NOT_PENDING: { status: 409, retryable: false, message: '이미 처리한 초대다.' },
  IDEMPOTENCY_KEY_REUSED: {
    status: 409,
    retryable: false,
    message: '요청을 처리하지 못했다. 페이지를 새로 고친 뒤 다시 시도한다.',
  },
  IDEMPOTENCY_KEY_IN_PROGRESS: {
    status: 409,
    retryable: true,
    message: '이전 요청을 처리하는 중이다.',
  },
  PAYLOAD_TOO_LARGE: { status: 413, retryable: false, message: '요청이 너무 크다.' },
  UNSUPPORTED_MEDIA_TYPE: {
    status: 415,
    retryable: false,
    message: '요청 형식이 올바르지 않다.',
  },
  VALIDATION_FAILED: {
    status: 422,
    retryable: false,
    message: '입력 항목을 확인한다.',
  },
  MODEL_UNRESOLVED: {
    status: 422,
    retryable: false,
    message: '정확한 모델 대응을 확인한 뒤 다시 검증한다.',
  },
  MODEL_AMBIGUOUS: {
    status: 422,
    retryable: false,
    message: '같은 정체성이 여러 모델을 가리킨다. 모델 대응을 검토한다.',
  },
  INVALID_SCENARIO: {
    status: 422,
    retryable: false,
    message: '계산할 수 없는 입력이 있다. 입력 오류를 고친 뒤 저장한다.',
  },
  UNSUPPORTED_SCHEMA_VERSION: {
    status: 422,
    retryable: false,
    message: '지원하지 않는 시나리오 형식이다.',
  },
  RUN_INCOMPLETE: {
    status: 422,
    retryable: false,
    message: '미산정 비용이 있는 결과는 승인할 수 없다.',
  },
  RUN_FAILED: { status: 422, retryable: false, message: '계산에 실패한 기록이다.' },
  ENGINE_VERSION_UNAVAILABLE: {
    status: 422,
    retryable: false,
    message: '요청한 계산 엔진 버전으로 계산할 수 없다.',
  },
  QUOTA_EXCEEDED: { status: 429, retryable: false, message: '저장 한도를 넘었다.' },
  INTERNAL_ERROR: {
    status: 500,
    retryable: false,
    message: '작업을 완료하지 못했다. 문제가 계속되면, 관리자에게 요청 ID를 전달한다.',
  },
  PLATFORM_NOT_CONFIGURED: {
    status: 503,
    retryable: false,
    message: '저장 기능을 사용할 수 없는 환경이다. 조회 화면은 계속 사용할 수 있다.',
  },
  STORAGE_UNAVAILABLE: {
    status: 503,
    retryable: true,
    message: '저장소에 연결하지 못했다. 잠시 뒤 다시 시도한다.',
  },
  INVALID_IMPORT: {
    status: 422,
    retryable: false,
    message: '파일을 읽을 수 없다. 오류 항목을 고친 뒤 다시 입력한다.',
  },
  INVALID_CHANGE_SET_TRANSITION: {
    status: 409,
    retryable: false,
    message: '현재 상태의 변경 세트에서는 요청한 동작을 수행할 수 없다.',
  },
  VALIDATION_REQUIRED: {
    status: 409,
    retryable: false,
    message: '현재 개정을 먼저 검증해야 한다.',
  },
  VALIDATION_BLOCKED: {
    status: 422,
    retryable: false,
    message: '발행을 막는 검증 문제를 먼저 해결해야 한다.',
  },
  VALIDATION_STALE: {
    status: 409,
    retryable: false,
    message: '검증한 뒤 현재 가격 버전이 바뀌었다. 다시 검증한다.',
  },
  WARNING_ACKNOWLEDGEMENT_REQUIRED: {
    status: 422,
    retryable: false,
    message: '모든 경고를 확인한 뒤 승인한다.',
  },
  SEPARATE_APPROVER_REQUIRED: {
    status: 403,
    retryable: false,
    message: '작성자가 아닌 다른 사용자가 승인해야 한다.',
  },
  BASE_RELEASE_CHANGED: {
    status: 409,
    retryable: false,
    message: '다른 발행이 먼저 현재 가격 버전을 바꿨다. 새 버전을 기반으로 다시 검토한다.',
  },
  APPROVAL_REVOKED: {
    status: 409,
    retryable: false,
    message: '승인자의 발행 권한이 회수되었다. 현재 권한이 있는 사용자가 다시 승인한다.',
  },
  EVIDENCE_UNAVAILABLE: {
    status: 503,
    retryable: true,
    message: '원문 근거를 읽지 못했다. 가격과 금액은 바뀌지 않았으며, 잠시 뒤 다시 시도한다.',
  },
  INGESTION_RUN_IN_PROGRESS: {
    status: 409,
    retryable: true,
    message: '같은 수집 실행이 진행 중이다. 잠시 뒤 상태를 확인한다.',
  },
  INGESTION_NOT_RESUMABLE: {
    status: 409,
    retryable: false,
    message: '이 수집 실행은 재개할 수 없다. 새 수집을 시작한다.',
  },
  INTEGRITY_VIOLATION: {
    status: 500,
    retryable: false,
    message: '변경 내용을 저장하지 못했다. 문제가 계속되면, 관리자에게 요청 ID를 전달한다.',
  },
  RELEASE_NOT_FOUND: {
    status: 404,
    retryable: false,
    message: '기준정보 릴리스를 찾을 수 없다.',
  },
  RELEASE_WITHDRAWN: {
    status: 409,
    retryable: false,
    message: '철회한 가격 버전은 새로 선택할 수 없다. 유효한 버전을 선택한다.',
  },
  CONTRACT_BASE_MISMATCH: {
    status: 409,
    retryable: false,
    message: '계약 버전의 기반 공개 버전과 선택한 공개 버전이 다르다.',
  },
  PRIVATE_REFERENCE_PUBLICATION_FORBIDDEN: {
    status: 403,
    retryable: false,
    message: '조직 계약 가격이나 조직 수동 환율을 포함한 견적은 공개 링크로 공유할 수 없다.',
  },
  IDENTITY_PROVIDER_UNAVAILABLE: {
    status: 503,
    retryable: true,
    message: '로그인 서비스에 연결하지 못했다. 잠시 뒤 다시 시도한다.',
  },
})

/** 오류 응답 본문이다. fieldErrors와 details는 값이 있을 때만 포함한다. */
export interface ErrorBody {
  readonly code: PlatformErrorCode
  readonly message: string
  readonly retryable: boolean
  readonly requestId: string
  readonly fieldErrors?: readonly FieldIssue[]
  readonly details?: Readonly<Record<string, unknown>>
}

export interface ErrorBodyOptions {
  readonly message?: string | null
  readonly fieldErrors?: readonly FieldIssue[]
  readonly details?: Readonly<Record<string, unknown>> | null
}

export function errorBody(
  code: PlatformErrorCode,
  requestId: string,
  options: ErrorBodyOptions = {},
): ErrorBody {
  const entry = ERROR_RESPONSES[code]
  return {
    code,
    message: options.message ?? entry.message,
    retryable: entry.retryable,
    requestId,
    ...(options.fieldErrors !== undefined && options.fieldErrors.length > 0
      ? { fieldErrors: options.fieldErrors }
      : {}),
    ...(options.details === undefined || options.details === null
      ? {}
      : { details: options.details }),
  }
}

/**
 * JSON 응답을 만든다. 기본 머리글은 Cache-Control: no-store와 X-Request-Id이고, 처리 결과가 지정한 머리글이 기본
 * 머리글보다 우선한다. 예를 들어 기준정보 API는 공개 캐시 머리글을 지정한다.
 */
export function jsonResponse(
  status: number,
  body: unknown,
  requestId: string,
  headers: Readonly<Record<string, string>> = {},
): Response {
  const merged = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  for (const [name, value] of Object.entries(headers)) {
    merged.set(name, value)
  }
  merged.set('X-Request-Id', requestId)
  return new Response(JSON.stringify(body), { status, headers: merged })
}

/** 다운로드 파일도 공개 캐시를 사용하지 않으며, 요청 ID를 응답에 포함한다. */
export function fileResponse(
  status: number,
  content: string | Uint8Array,
  requestId: string,
  headers: Readonly<Record<string, string>> = {},
): Response {
  const merged = new Headers({
    'Content-Type': 'application/octet-stream',
    'Cache-Control': 'no-store',
    ...headers,
  })
  merged.set('X-Request-Id', requestId)
  // 바이트는 복사한 ArrayBuffer로 전송해, 호출자가 이후에 배열을 바꿔도 응답 본문이 바뀌지 않게 한다.
  const body = typeof content === 'string' ? content : content.slice().buffer
  return new Response(body, { status, headers: merged })
}
