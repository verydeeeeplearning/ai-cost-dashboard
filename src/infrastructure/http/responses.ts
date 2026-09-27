import type { FieldIssue } from '@/application/errors'
import type { PlatformErrorCode } from '@/application/platform/platform-errors'

/** 오류 코드별 HTTP 상태, 재시도 가능 여부, 기본 문구다(2B 계획 API 명세의 오류 코드 표). */
export const ERROR_RESPONSES: Readonly<
  Record<
    PlatformErrorCode,
    { readonly status: number; readonly retryable: boolean; readonly message: string }
  >
> = Object.freeze({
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
