/** Application 계층이 반환하는 오류 코드다. 화면 문구는 이 코드로 연결한다. */
export type ApplicationErrorCode =
  | 'RELEASE_NOT_FOUND'
  | 'WORKLOAD_SET_NOT_FOUND'
  | 'REFERENCE_DATA_INVALID'
  | 'REFERENCE_DATA_CONFLICT'
  | 'REFERENCE_DATA_UNAVAILABLE'
  | 'INVALID_SCENARIO'
  | 'SHARE_STATE_INVALID'
  | 'SHARE_STATE_VERSION_MISMATCH'
  | 'SHARE_STATE_TOO_LONG'
  | 'SHARE_STATE_CONTRACT_BLOCKED'
  | 'SHARE_STATE_PRIVATE_REFERENCE_BLOCKED'
  | 'STORAGE_UNAVAILABLE'
  | 'SCENARIO_NOT_FOUND'
  | 'STORED_SCENARIO_INVALID'
  | 'SCENARIO_NAME_TAKEN'
  | 'INVALID_MEASUREMENT_FILE'
  | 'BENCHMARK_SNAPSHOT_NOT_FOUND'
  | 'MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND'

/** 입력 항목 하나의 오류다. path는 입력 구조의 위치이며, 예를 들어 'workloads.agentic.participationRates.Y1'이다. */
export interface FieldIssue {
  readonly path: string
  readonly code: string
  readonly message: string
}

export class ApplicationError extends Error {
  readonly code: ApplicationErrorCode
  readonly issues: readonly FieldIssue[]

  constructor(code: ApplicationErrorCode, message: string, issues: readonly FieldIssue[] = []) {
    super(message)
    this.name = 'ApplicationError'
    this.code = code
    this.issues = Object.freeze(issues.map((issue) => Object.freeze({ ...issue })))
  }
}

export interface ApplicationErrorDto {
  readonly code: ApplicationErrorCode
  readonly message: string
  readonly issues: readonly FieldIssue[]
}

/** 유스케이스 결과다. 실패하면 오류 코드와 입력 항목별 오류를 반환한다. */
export type Result<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: ApplicationErrorDto }

export function success<T>(value: T): Result<T> {
  return Object.freeze({ ok: true, value })
}

export function failure<T>(error: ApplicationError): Result<T> {
  return Object.freeze({
    ok: false,
    error: Object.freeze({ code: error.code, message: error.message, issues: error.issues }),
  })
}

/**
 * 결과의 값을 반환한다. 실패한 결과이면 같은 오류 코드와 항목의 ApplicationError를 던진다. 다른 포트의 결과를 받아
 * 유스케이스의 실패로 그대로 전달할 때 사용한다.
 */
export function valueOrThrow<T>(result: Result<T>): T {
  if (result.ok) {
    return result.value
  }
  throw new ApplicationError(result.error.code, result.error.message, result.error.issues)
}
