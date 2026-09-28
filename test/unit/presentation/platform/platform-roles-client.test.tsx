import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MeDto } from '@/application/platform/dtos/me'
import { PlatformRolesClient } from '@/app/settings/platform/platform-roles-client'

const mocks = vi.hoisted(() => ({ request: vi.fn(), useAuth: vi.fn() }))
const api = { request: mocks.request }
vi.mock('@clerk/nextjs', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/app/platform-services', () => ({ usePlatformApiClient: () => api }))
const me: MeDto = {
  provisioned: true,
  user: {
    id: '00000000-0000-4000-8000-000000000101',
    email: 'admin@example.com',
    displayName: '관리자',
  },
  organizations: [],
  platformRoles: ['platform_admin'],
  pendingInvitationCount: 0,
}
const user = {
  user: {
    id: '00000000-0000-4000-8000-000000000102',
    email: 'publisher@example.com',
    displayName: null,
  },
  roles: [],
}
beforeEach(() => {
  vi.clearAllMocks()
  mocks.useAuth.mockReturnValue({ isLoaded: true, isSignedIn: true, userId: 'clerk-one' })
})
describe('플랫폼 역할 API 연결과 사용자 변경', () => {
  it('정확한 이메일과 커서를 사용하며 제한 인자를 받지 않는 R1에 limit를 보내지 않는다', async () => {
    mocks.request.mockImplementation(async (path: string) => {
      if (path === '/api/me') return me
      if (path.endsWith('&cursor=next-user')) return { items: [], nextCursor: null }
      return { items: [user], nextCursor: 'next-user' }
    })
    render(<PlatformRolesClient />)
    fireEvent.change(await screen.findByRole('textbox', { name: '사용자 ID 또는 이메일' }), {
      target: { value: 'publisher@example.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: '조회' }))
    expect(await screen.findByRole('table', { name: '플랫폼 역할' })).toBeVisible()
    expect(mocks.request).toHaveBeenCalledWith('/api/platform/roles?email=publisher%40example.com')
    expect(mocks.request).toHaveBeenCalledWith(
      '/api/platform/roles?email=publisher%40example.com&cursor=next-user',
    )
  })
  it('Clerk 사용자가 바뀌면 다음 계정 조회를 기다리는 동안 이전 사용자 결과를 표시하지 않는다', async () => {
    mocks.request.mockImplementation(async (path: string) =>
      path === '/api/me' ? me : { items: [user], nextCursor: null },
    )
    const view = render(<PlatformRolesClient />)
    fireEvent.change(await screen.findByRole('textbox', { name: '사용자 ID 또는 이메일' }), {
      target: { value: 'publisher@example.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: '조회' }))
    await screen.findByRole('table', { name: '플랫폼 역할' })
    let resolve!: (me: MeDto) => void
    mocks.request.mockImplementation(
      () =>
        new Promise<MeDto>((done) => {
          resolve = done
        }),
    )
    mocks.useAuth.mockReturnValue({ isLoaded: true, isSignedIn: true, userId: 'clerk-two' })
    view.rerender(<PlatformRolesClient />)
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    await waitFor(() => expect(resolve).toBeTypeOf('function'))
    await act(async () => {
      resolve({ ...me, user: { ...me.user!, id: 'app-two' }, platformRoles: [] })
    })
    expect(await screen.findByText('플랫폼 관리자 권한이 필요하다.')).toBeVisible()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
  it('로그인 전에는 계정 API를 읽지 않고 로그인 주소를 제공한다', () => {
    mocks.useAuth.mockReturnValue({ isLoaded: true, isSignedIn: false, userId: null })
    render(<PlatformRolesClient />)
    expect(screen.getByRole('link', { name: '로그인' })).toHaveAttribute(
      'href',
      '/sign-in?redirect_url=/settings/platform',
    )
    expect(mocks.request).not.toHaveBeenCalled()
  })
})
