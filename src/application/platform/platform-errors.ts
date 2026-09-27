import type { FieldIssue } from '@/application/errors'

/**
 * 플랫폼 API가 반환하는 오류 코드다. 단계 1은 공통 처리 함수가 사용하는 코드만 정의하고, 단계 3에서 계획의 오류 코드
 * 표 전체로 확장한다.
 */
export type PlatformErrorCode =
  | 'INTERNAL_ERROR'
  | 'PLATFORM_NOT_CONFIGURED'
  | 'STORAGE_UNAVAILABLE'
  | 'INTEGRITY_VIOLATION'
  | 'RELEASE_NOT_FOUND'

export interface PlatformErrorOptions {
  /** 입력 항목별 오류다. 응답 본문의 fieldErrors가 된다. */
  readonly fieldErrors?: readonly FieldIssue[]
  /** 화면이 다음 동작을 제안하는 데 필요한 값이다. 예를 들어 충돌 응답의 최신 상태다. */
  readonly details?: Readonly<Record<string, unknown>>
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

  constructor(code: PlatformErrorCode, message?: string, options: PlatformErrorOptions = {}) {
    super(message ?? code)
    this.name = 'PlatformError'
    this.code = code
    this.publicMessage = message ?? null
    this.fieldErrors = Object.freeze(
      (options.fieldErrors ?? []).map((issue) => Object.freeze({ ...issue })),
    )
    this.details = options.details === undefined ? null : Object.freeze({ ...options.details })
  }
}
