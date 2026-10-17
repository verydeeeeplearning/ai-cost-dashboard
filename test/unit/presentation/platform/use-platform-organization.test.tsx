import { StrictMode, type PropsWithChildren } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MeDto } from '@/application/platform/dtos/me'
import { UNPROVISIONED_ME } from '@/application/platform/dtos/me'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import {
  selectPlatformOrganization,
  usePlatformOrganization,
} from '@/app/use-platform-organization'

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  client: vi.fn(),
  api: { request: vi.fn() },
}))
vi.mock('@clerk/nextjs', () => ({ useAuth: mocks.auth }))
vi.mock('@/app/platform-services', () => ({ usePlatformApiClient: mocks.client }))

const organizationKey = 'ai-cost-dashboard:current-organization'
const signedIn = {
  isLoaded: true,
  isSignedIn: true,
  userId: 'clerk-user-a',
  sessionId: 'session-a',
}
function account(name = '현재 사용자'): MeDto {
  return {
    provisioned: true,
    user: { id: 'database-user-a', email: null, displayName: name },
    organizations: ['organization-a', 'organization-b'].map((id) => ({
      id,
      name: id,
      kind: 'team',
      roles: ['viewer'],
      permissions: ['enterprise.read'],
      memberCount: 1,
      joinedAt: '2026-10-15T00:00:00Z',
      createdAt: '2026-10-15T00:00:00Z',
    })),
    platformRoles: [],
    pendingInvitationCount: 0,
  }
}
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}
function strict({ children }: PropsWithChildren) {
  return <StrictMode>{children}</StrictMode>
}

describe('현재 세션의 조직 조회와 진행 중 요청', () => {
  beforeEach(() => {
    mocks.auth.mockReset().mockReturnValue(signedIn)
    mocks.api.request.mockReset()
    mocks.client.mockReset().mockReturnValue(mocks.api)
    localStorage.clear()
  })

  it('StrictMode의 effect 재실행은 진행 중 GET 한 번을 공유합니다', async () => {
    const read = deferred<MeDto>()
    mocks.api.request.mockReturnValue(read.promise)
    const hook = renderHook(usePlatformOrganization, { wrapper: strict })
    await act(async () => read.resolve(account()))
    expect(mocks.api.request).toHaveBeenCalledExactlyOnceWith('/api/me')
    expect(hook.result.current.me).toEqual(account())
  })

  it('StrictMode에서도 미등록 GET 뒤 필요한 계정 준비 POST는 한 번입니다', async () => {
    const read = deferred<MeDto>(),
      provision = deferred<MeDto>()
    mocks.api.request.mockImplementation((_path, options) =>
      options?.method === 'POST' ? provision.promise : read.promise,
    )
    const hook = renderHook(usePlatformOrganization, { wrapper: strict })
    await act(async () => read.resolve(UNPROVISIONED_ME))
    await act(async () => provision.resolve(account()))
    expect(mocks.api.request.mock.calls).toEqual([
      ['/api/me'],
      ['/api/me', { method: 'POST', body: {} }],
    ])
    expect(hook.result.current.me).toEqual(account())
  })

  it('완료 후 실제로 다시 마운트하면 계정과 현재 권한을 새로 읽습니다', async () => {
    mocks.api.request.mockResolvedValueOnce(account()).mockResolvedValueOnce(account('새 조회'))
    const first = renderHook(usePlatformOrganization)
    await waitFor(() => expect(first.result.current.me).toEqual(account()))
    first.unmount()
    const second = renderHook(usePlatformOrganization)
    await waitFor(() => expect(second.result.current.me).toEqual(account('새 조회')))
    expect(mocks.api.request).toHaveBeenCalledTimes(2)
  })

  it('reload는 진행 중인 이전 요청을 재사용하지 않고 늦은 응답을 버립니다', async () => {
    const first = deferred<MeDto>(),
      second = deferred<MeDto>()
    mocks.api.request.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const hook = renderHook(usePlatformOrganization)
    act(() => hook.result.current.reload())
    expect(mocks.api.request).toHaveBeenCalledTimes(2)
    await act(async () => second.resolve(account('새 요청')))
    await act(async () => first.resolve(account('이전 요청')))
    expect(hook.result.current.me).toEqual(account('새 요청'))
  })

  it('선택 조직과 다른 탭의 조직 변경은 이전 me를 가리고 다시 읽습니다', async () => {
    const changed = deferred<MeDto>(),
      storage = deferred<MeDto>()
    mocks.api.request
      .mockResolvedValueOnce(account())
      .mockReturnValueOnce(changed.promise)
      .mockReturnValueOnce(storage.promise)
    const hook = renderHook(usePlatformOrganization)
    await waitFor(() => expect(hook.result.current.me).toEqual(account()))
    act(() => selectPlatformOrganization('organization-b'))
    expect(hook.result.current.me).toBeNull()
    expect(hook.result.current.organization).toBeNull()
    await act(async () => changed.resolve(account()))
    expect(hook.result.current.organization?.id).toBe('organization-b')
    act(() => {
      localStorage.setItem(organizationKey, 'organization-a')
      window.dispatchEvent(new StorageEvent('storage', { key: organizationKey }))
    })
    expect(hook.result.current.me).toBeNull()
    await act(async () => storage.resolve(account()))
    expect(hook.result.current.organization?.id).toBe('organization-a')
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: '다른 설정' })))
    expect(mocks.api.request).toHaveBeenCalledTimes(3)
  })

  it('같은 사용자라도 session이 바뀌면 이전 me를 반환하지 않습니다', async () => {
    const next = deferred<MeDto>()
    mocks.api.request.mockResolvedValueOnce(account()).mockReturnValueOnce(next.promise)
    const hook = renderHook(usePlatformOrganization)
    await waitFor(() => expect(hook.result.current.me).toEqual(account()))
    mocks.auth.mockReturnValue({ ...signedIn, sessionId: 'session-b' })
    hook.rerender()
    expect(hook.result.current.me).toBeNull()
    expect(mocks.api.request).toHaveBeenCalledTimes(2)
    await act(async () => next.resolve(account('새 세션')))
    expect(hook.result.current.me).toEqual(account('새 세션'))
  })

  it('사용자가 바뀌면 이전 사용자의 늦은 성공과 오류를 적용하지 않습니다', async () => {
    const first = deferred<MeDto>(),
      second = deferred<MeDto>()
    mocks.api.request.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const hook = renderHook(usePlatformOrganization)
    mocks.auth.mockReturnValue({ ...signedIn, userId: 'clerk-user-b', sessionId: 'session-b' })
    hook.rerender()
    await act(async () => second.resolve(account('다른 사용자')))
    await act(async () => first.reject(new PlatformApiError(403, { message: '이전 사용자 오류' })))
    expect(hook.result.current.me).toEqual(account('다른 사용자'))
    expect(hook.result.current.error).toBeNull()
  })

  it.each([
    { isLoaded: true, isSignedIn: false },
    { isLoaded: false, isSignedIn: undefined },
  ])('로그인 상태 %j에서는 이전 조직과 계정을 반환하지 않습니다', async (auth) => {
    mocks.api.request.mockResolvedValue(account())
    const hook = renderHook(usePlatformOrganization)
    await waitFor(() => expect(hook.result.current.me).toEqual(account()))
    mocks.auth.mockReturnValue({ ...signedIn, ...auth })
    hook.rerender()
    expect(hook.result.current.me).toBeNull()
    expect(hook.result.current.organization).toBeNull()
    expect(mocks.api.request).toHaveBeenCalledOnce()
  })

  it.each(['logout', 'unmount'] as const)(
    '%s 뒤 늦은 미등록 GET은 계정 준비 POST로 이어가지 않습니다',
    async (boundary) => {
      const read = deferred<MeDto>()
      mocks.api.request.mockReturnValueOnce(read.promise).mockResolvedValue(account())
      const hook = renderHook(usePlatformOrganization)
      if (boundary === 'unmount') hook.unmount()
      else {
        mocks.auth.mockReturnValue({ ...signedIn, isSignedIn: false })
        hook.rerender()
      }
      await act(async () => read.resolve(UNPROVISIONED_ME))
      expect(mocks.api.request).toHaveBeenCalledExactlyOnceWith('/api/me')
      if (boundary === 'logout') expect(hook.result.current.me).toBeNull()
    },
  )

  it.each([401, 403])('%s 실패는 이전 me를 제거하고 새 retry를 허용합니다', async (status) => {
    const failed = deferred<MeDto>(),
      retry = deferred<MeDto>()
    mocks.api.request
      .mockResolvedValueOnce(account())
      .mockReturnValueOnce(failed.promise)
      .mockReturnValueOnce(retry.promise)
    const hook = renderHook(usePlatformOrganization)
    await waitFor(() => expect(hook.result.current.me).toEqual(account()))
    act(() => hook.result.current.reload())
    await act(async () =>
      failed.reject(new PlatformApiError(status, { message: '현재 권한 확인' })),
    )
    expect(hook.result.current.me).toBeNull()
    expect(hook.result.current.organization).toBeNull()
    expect(hook.result.current.error).toBe('현재 권한 확인')
    act(() => hook.result.current.reload())
    expect(hook.result.current.error).toBeNull()
    await act(async () => retry.resolve(account('다시 확인')))
    expect(hook.result.current.me).toEqual(account('다시 확인'))
    expect(mocks.api.request).toHaveBeenCalledTimes(3)
  })

  it('API 클라이언트가 바뀌면 이전 자료를 가리고 새 클라이언트를 사용합니다', async () => {
    const next = deferred<MeDto>(),
      api = { request: vi.fn().mockReturnValue(next.promise) }
    mocks.api.request.mockResolvedValue(account())
    const hook = renderHook(usePlatformOrganization)
    await waitFor(() => expect(hook.result.current.me).toEqual(account()))
    mocks.client.mockReturnValue(api)
    hook.rerender()
    expect(hook.result.current.me).toBeNull()
    expect(api.request).toHaveBeenCalledExactlyOnceWith('/api/me')
    await act(async () => next.resolve(account('새 API')))
    expect(hook.result.current.me).toEqual(account('새 API'))
  })
})
