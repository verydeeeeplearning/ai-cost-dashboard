import { describe, expect, it } from 'vitest'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { COPY } from '@/presentation/copy'

describe('플랫폼 화면 오류 문구', () => {
  it('API 오류를 2A와 같은 코드, 문구, 입력 항목 형식으로 연결한다', () => {
    const error = new PlatformApiError(422, {
      code: 'VALIDATION_FAILED',
      message: '이름을 확인한다.',
      retryable: false,
      requestId: 'request-1',
      fieldErrors: [{ path: 'name', code: 'too_small', message: '이름이 필요하다.' }],
    })
    expect(platformScreenError(error)).toEqual({
      code: 'VALIDATION_FAILED',
      message: '이름을 확인한다.',
      issues: [{ path: 'name', code: 'too_small', message: '이름이 필요하다.' }],
      requestId: 'request-1',
      retryable: false,
    })
  })

  it('예상하지 못한 오류의 내부 메시지는 화면에 표시하지 않는다', () => {
    const error = platformScreenError(new Error('private database details'))
    expect(error).toMatchObject({
      code: 'UNEXPECTED_ERROR',
      message: COPY.unexpectedError,
      issues: [],
    })
    expect(error.message).not.toContain('database')
  })
})
it('공개 근거 미준비 코드는 조치 안내로 표시하고 요청 식별자는 보존합니다', () => {
  const error = new Error('PUBLIC_MACRO_CAPTURE_NOT_READY')
  error.name = 'PlatformApiError'
  Object.assign(error, {
    code: 'VALIDATION_REQUIRED',
    requestId: 'request-reference',
    retryable: false,
  })
  const result = platformScreenError(error)
  expect(result.message).toContain('공개 금리 근거')
  expect(result.message).toContain('게시 담당자')
  expect(result.requestId).toBe('request-reference')
})
