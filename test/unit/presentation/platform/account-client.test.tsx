import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MeDto, OrganizationSummary } from '@/application/platform/dtos/me'
import type { InvitationDto } from '@/application/platform/dtos/organizations'
import { AccountClient } from '@/app/account/account-client'
import { ManagementNavRail } from '@/app/management-nav'

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  useAuth: vi.fn(),
  openUserProfile: vi.fn(),
  signOut: vi.fn(),
}))
const api = { request: mocks.request }

vi.mock('@clerk/nextjs', () => ({
  useAuth: mocks.useAuth,
  useClerk: () => ({ openUserProfile: mocks.openUserProfile, signOut: mocks.signOut }),
}))
vi.mock('@/app/platform-services', () => ({ usePlatformApiClient: () => api }))

const first: OrganizationSummary = {
  id: 'organization-one',
  name: '첫 조직',
  kind: 'personal',
  roles: ['admin'],
  permissions: ['project.read', 'membership.manage'],
  memberCount: 1,
  joinedAt: '2026-09-01T00:00:00.000Z',
  createdAt: '2026-09-01T00:00:00.000Z',
}
const second: OrganizationSummary = {
  ...first,
  id: 'organization-two',
  name: '둘째 조직',
  kind: 'team',
  roles: ['viewer'],
  permissions: ['project.read'],
  joinedAt: '2026-09-02T00:00:00.000Z',
}
const me: MeDto = {
  provisioned: true,
  user: { id: 'user-one', email: 'member@example.com', displayName: '구성원' },
  organizations: [first],
  platformRoles: [],
  pendingInvitationCount: 1,
}
const invitation: InvitationDto = {
  id: 'invitation-one',
  organization: { id: second.id, name: second.name },
  email: 'member@example.com',
  roles: ['viewer'],
  status: 'pending',
  invitedBy: { id: 'user-two', displayName: '초대자' },
  createdAt: '2026-09-02T00:00:00.000Z',
  expiresAt: '2026-09-09T00:00:00.000Z',
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  mocks.useAuth.mockReturnValue({ isLoaded: true, isSignedIn: true, userId: 'clerk-one' })
})

describe('AccountClient', () => {
  it('내 조직과 초대를 조회하고, 초대 수락 후 새 조직 선택을 반영한다', async () => {
    let accepted = false
    mocks.request.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (path === '/api/me') return accepted ? { ...me, organizations: [first, second] } : me
      if (path === '/api/me/invitations') return { items: accepted ? [] : [invitation] }
      if (path === '/api/invitations/invitation-one/accept' && options?.method === 'POST') {
        accepted = true
        return { organization: second }
      }
      throw new Error(`예상하지 못한 경로: ${path}`)
    })

    render(<AccountClient />)
    expect(await screen.findByRole('table', { name: '소속 조직' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '수락' }))
    expect(await screen.findByRole('dialog', { name: '현재 조직 선택' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '선택' }))
    expect(localStorage.getItem('ai-cost-dashboard:current-organization')).toBe(second.id)
    expect(mocks.request).toHaveBeenCalledWith('/api/invitations/invitation-one/accept', {
      method: 'POST',
      body: {},
    })
    await waitFor(() => expect(screen.getByText('둘째 조직')).toBeInTheDocument())
  })

  it('로그인하지 않은 상태에서는 계정 API를 요청하지 않는다', () => {
    mocks.useAuth.mockReturnValue({ isLoaded: true, isSignedIn: false })
    render(<AccountClient />)
    expect(screen.getByRole('link', { name: '로그인' })).toHaveAttribute(
      'href',
      '/sign-in?redirect_url=/account',
    )
    expect(mocks.request).not.toHaveBeenCalled()
  })

  it('관리자 수를 확인할 수 없으면 탈퇴 버튼을 비활성화한다', async () => {
    mocks.request.mockImplementation(async (path: string) => {
      if (path === '/api/me') return { ...me, organizations: [{ ...first, memberCount: 2 }] }
      if (path === '/api/me/invitations') return { items: [] }
      if (path.includes('/members?')) throw new Error('구성원 목록을 불러올 수 없다.')
      throw new Error(`예상하지 못한 경로: ${path}`)
    })
    render(<AccountClient />)
    expect(await screen.findByRole('button', { name: '탈퇴' })).toBeDisabled()
    expect(screen.getByText('다른 구성원에게 관리자 역할을 먼저 부여한다.')).toBeInTheDocument()
  })
})

describe('ManagementNavRail', () => {
  it('전달받은 프로젝트 문맥을 실적 메뉴에 연결한다', () => {
    mocks.request.mockResolvedValue(me)
    render(
      <ManagementNavRail
        workflow
        projectId="selected-project"
        currentPath="/models"
        hrefFor={(path) => `${path}?rev=stored-revision`}
      />,
    )
    expect(screen.getByRole('link', { name: '실적·변경' })).toHaveAttribute(
      'href',
      '/projects/selected-project/actuals',
    )
  })
  it('계정 전환 중에는 이전 관리자의 역할 링크와 조직 이름을 표시하지 않는다', async () => {
    mocks.request.mockResolvedValue({ ...me, platformRoles: ['platform_admin'] })
    const view = render(<ManagementNavRail currentPath="/account" hrefFor={(path) => path} />)
    await screen.findByRole('link', { name: '플랫폼 역할 관리' })
    mocks.request.mockImplementation(() => new Promise(() => {}))
    mocks.useAuth.mockReturnValue({ isLoaded: true, isSignedIn: true, userId: 'clerk-two' })
    view.rerender(<ManagementNavRail currentPath="/account" hrefFor={(path) => path} />)
    expect(screen.queryByRole('link', { name: '플랫폼 역할 관리' })).not.toBeInTheDocument()
    expect(screen.queryByText(first.name)).not.toBeInTheDocument()
  })
  it('현재 조직을 바꾸면 선택을 저장하고, 그 조직의 관리 권한을 적용한다', async () => {
    mocks.request.mockResolvedValue({ ...me, organizations: [first, second] })
    render(<ManagementNavRail currentPath="/account" hrefFor={(path) => path} />)
    const selector = await screen.findByRole('combobox', { name: '현재 조직' })
    expect(screen.getByRole('link', { name: '조직 설정' })).toBeInTheDocument()
    fireEvent.change(selector, { target: { value: second.id } })
    expect(localStorage.getItem('ai-cost-dashboard:current-organization')).toBe(second.id)
    expect(screen.queryByRole('link', { name: '조직 설정' })).not.toBeInTheDocument()
    await waitFor(() => expect(mocks.request).toHaveBeenCalledWith('/api/me'))
  })
})
