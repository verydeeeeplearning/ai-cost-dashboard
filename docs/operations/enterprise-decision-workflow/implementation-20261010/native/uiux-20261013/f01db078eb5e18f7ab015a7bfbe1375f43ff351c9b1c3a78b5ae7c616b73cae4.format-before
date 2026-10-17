import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useServerCommand } from '@/app/enterprise/server/server-workspace-session'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'

describe('S 명령 오류와 원래 재전송 정책', () => {
  it('clear에 같은 원본 오류를 전달해 권리 회수와 충돌 보존을 구분하게 합니다', async () => {
    const clear = vi.fn()
    const error = new PlatformApiError(409, { code: 'REVISION_CONFLICT' })
    const { result } = renderHook(() => useServerCommand(clear))
    await act(async () => {
      await result.current.run(async () => {
        throw error
      })
    })
    expect(clear).toHaveBeenCalledExactlyOnceWith(error)
  })
  it.each([
    [401, 'UNAUTHORIZED', '현재 권한'],
    [403, 'FORBIDDEN', '현재 권한'],
    [409, 'REVISION_CONFLICT', '다른 변경'],
    [422, 'INVALID_INPUT', '입력'],
    [500, 'INTERNAL_ERROR', '서버'],
  ])(
    'HTTP %s를 업무문장과 기술근거로 나누고 기존 clear를 유지합니다',
    async (status, code, phrase) => {
      const clear = vi.fn()
      const { result } = renderHook(() => useServerCommand(clear))
      const work = vi.fn(async () => {
        throw new PlatformApiError(status as number, { code, requestId: 'fixed-request' })
      })
      await act(async () => {
        await result.current.run(work)
      })
      expect(clear).toHaveBeenCalledTimes(1)
      expect(work).toHaveBeenCalledTimes(1)
      expect(result.current.busy).toBe(false)
      expect(result.current.error).toContain(phrase)
      expect(result.current.error).not.toContain('HTTP')
      expect(result.current.error).not.toContain('입력 보존')
      expect(result.current.errorDetails).toEqual({ code, status, requestId: 'fixed-request' })
    },
  )

  it('응답 유실은 결과 미확정으로 표시하며 같은 요청의 키와 본문을 재사용합니다', async () => {
    const { result } = renderHook(() => useServerCommand(vi.fn()))
    const body = { revisionId: 'fixed', amount: '0' }
    const key = result.current.key('save', body)
    const work = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    })
    await act(async () => {
      await result.current.run(work)
    })
    expect(result.current.error).toContain('처리 결과를 확인하지 못했습니다')
    expect(work).toHaveBeenCalledTimes(1)
    expect(result.current.key('save', body)).toBe(key)
    await act(async () => {
      result.current.retry()
    })
    await waitFor(() => expect(work).toHaveBeenCalledTimes(2))
    expect(result.current.key('save', body)).toBe(key)
    expect(result.current.key('save', { ...body, amount: '1' })).not.toBe(key)
  })

  it('언마운트 뒤 늦은 실패는 clear와 오류표시를 실행하지 않습니다', async () => {
    let reject!: (error: Error) => void
    const clear = vi.fn()
    const { result, unmount } = renderHook(() => useServerCommand(clear))
    const failure = new Promise<void>((_, fail) => {
      reject = fail
    })
    let pending!: Promise<void>
    act(() => {
      pending = result.current.run(() => failure)
    })
    unmount()
    await act(async () => {
      reject(new PlatformApiError(403, { code: 'FORBIDDEN' }))
      await pending
    })
    expect(clear).not.toHaveBeenCalled()
  })
})
