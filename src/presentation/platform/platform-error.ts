import type { FieldIssue } from '@/application/errors'
import { COPY } from '@/presentation/copy'
import { UNEXPECTED_ERROR } from '@/presentation/view-models/screen-result'

/** 2A 화면 오류처럼 코드, 문구, 입력 항목을 표시하되, 플랫폼 요청 ID도 보존한다. */
export interface PlatformScreenError {
  readonly code: string
  readonly message: string
  readonly issues: readonly FieldIssue[]
  readonly requestId: string | null
  readonly retryable: boolean
}

/** API 클라이언트가 아닌 예외의 내부 메시지는 화면에 전달하지 않는다. */
export function platformScreenError(error: unknown): PlatformScreenError {
  if (error instanceof Error && error.name === 'PlatformApiError') {
    const api = error as Error & {
      readonly code?: unknown
      readonly fieldErrors?: unknown
      readonly requestId?: unknown
      readonly retryable?: unknown
    }
    if (typeof api.code === 'string') {
      return {
        code: api.code,
        message: api.message,
        issues: Array.isArray(api.fieldErrors) ? api.fieldErrors.filter(isFieldIssue) : [],
        requestId: typeof api.requestId === 'string' ? api.requestId : null,
        retryable: api.retryable === true,
      }
    }
  }
  return {
    code: UNEXPECTED_ERROR,
    message: COPY.unexpectedError,
    issues: [],
    requestId: null,
    retryable: false,
  }
}

function isFieldIssue(value: unknown): value is FieldIssue {
  return (
    value !== null &&
    typeof value === 'object' &&
    'path' in value &&
    typeof value.path === 'string' &&
    'code' in value &&
    typeof value.code === 'string' &&
    'message' in value &&
    typeof value.message === 'string'
  )
}
