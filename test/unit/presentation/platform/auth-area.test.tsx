import { render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthArea } from '@/app/auth-area'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'

const mock = vi.hoisted(() => ({ request: vi.fn(), auth: vi.fn() }))
vi.mock('@clerk/nextjs', () => ({
  useAuth: mock.auth,
  SignedIn: () => {
    throw new Error('Core 3은 SignedIn을 지원하지 않는다.')
  },
  SignedOut: () => {
    throw new Error('Core 3은 SignedOut을 지원하지 않는다.')
  },
  Show: ({ when, children }: { readonly when: string; readonly children: ReactNode }) => {
    const signedIn = mock.auth().isSignedIn === true
    return (when === 'signed-in' ? signedIn : !signedIn) ? children : null
  },
  SignInButton: ({ children }: { readonly children: ReactNode }) => children,
  UserButton: () => <button type="button">계정 메뉴</button>,
}))
vi.mock('@/app/platform-services', () => ({
  usePlatformApiClient: () => ({ request: mock.request }),
}))

describe('첫 로그인 계정 준비', () => {
  beforeEach(() => {
    mock.request.mockReset()
    mock.auth.mockReset()
    sessionStorage.clear()
    localStorage.clear()
  })

  it('방문자에게 로그인 버튼을 표시하고, 계정 등록 API를 요청하지 않는다', () => {
    mock.auth.mockReturnValue({ isLoaded: true, isSignedIn: false, sessionId: null })
    render(<AuthArea />)
    expect(screen.getByRole('button', { name: '로그인' })).toBeVisible()
    expect(screen.queryByRole('button', { name: '계정 메뉴' })).not.toBeInTheDocument()
    expect(mock.request).not.toHaveBeenCalled()
  })

  it('같은 탭의 같은 세션에서는 POST /api/me를 한 번 실행하고, 첫 조직을 보관한다', async () => {
    mock.auth.mockReturnValue({ isLoaded: true, isSignedIn: true, sessionId: 'session-once' })
    mock.request.mockResolvedValue({
      created: true,
      organizations: [{ id: 'organization-one' }],
    })
    const first = render(<AuthArea />)
    await waitFor(() => expect(mock.request).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(sessionStorage.getItem('ai-cost-dashboard:provisioned:session-once')).toBe('done'),
    )
    expect(localStorage.getItem('ai-cost-dashboard:current-organization')).toBe('organization-one')
    first.unmount()
    render(<AuthArea />)
    expect(mock.request).toHaveBeenCalledTimes(1)
  })

  it('현재 조직이 가입한 조직이면, 저장한 선택을 유지한다', async () => {
    mock.auth.mockReturnValue({ isLoaded: true, isSignedIn: true, sessionId: 'session-choice' })
    localStorage.setItem('ai-cost-dashboard:current-organization', 'organization-two')
    mock.request.mockResolvedValue({
      created: false,
      organizations: [{ id: 'organization-one' }, { id: 'organization-two' }],
    })
    render(<AuthArea />)
    await waitFor(() => expect(mock.request).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(sessionStorage.getItem('ai-cost-dashboard:provisioned:session-choice')).toBe('done'),
    )
    expect(localStorage.getItem('ai-cost-dashboard:current-organization')).toBe('organization-two')
  })

  it('계정 준비 요청이 실패하면, 서버의 공개 오류 문구를 알린다', async () => {
    mock.auth.mockReturnValue({ isLoaded: true, isSignedIn: true, sessionId: 'session-failure' })
    mock.request.mockRejectedValue(
      new PlatformApiError(503, {
        code: 'IDENTITY_PROVIDER_UNAVAILABLE',
        message: '로그인 정보를 확인하지 못했다. 잠시 뒤 다시 시도한다.',
        requestId: 'request-1',
      }),
    )
    render(<AuthArea />)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '로그인 정보를 확인하지 못했다. 잠시 뒤 다시 시도한다.',
    )
  })
})
