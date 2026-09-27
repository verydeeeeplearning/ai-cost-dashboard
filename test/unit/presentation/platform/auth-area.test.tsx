import { render, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthArea } from '@/app/auth-area'

const mock = vi.hoisted(() => ({ request: vi.fn(), auth: vi.fn() }))
vi.mock('@clerk/nextjs', () => ({
  useAuth: mock.auth,
  SignedIn: ({ children }: { readonly children: ReactNode }) => children,
  SignedOut: () => null,
  SignInButton: ({ children }: { readonly children: ReactNode }) => children,
  UserButton: () => null,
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
})
