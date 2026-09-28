import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MeDto, OrganizationSummary } from '@/application/platform/dtos/me'
import type { MemberDto } from '@/application/platform/use-cases/organizations/list-members'
import { OrganizationSettingsClient } from '@/app/settings/organization/organization-settings-client'

const mocks = vi.hoisted(() => ({ request: vi.fn(), useAuth: vi.fn() }))
const api = { request: mocks.request }
vi.mock('@clerk/nextjs', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/app/platform-services', () => ({ usePlatformApiClient: () => api }))

const organization: OrganizationSummary = {
  id: 'organization-one',
  name: '연구 조직',
  kind: 'team',
  roles: ['admin'],
  permissions: ['project.read', 'membership.manage'],
  memberCount: 1,
  joinedAt: '2026-09-01T00:00:00.000Z',
  createdAt: '2026-08-01T00:00:00.000Z',
}
const me: MeDto = {
  provisioned: true,
  user: { id: 'owner', displayName: '관리자', email: 'owner@example.com' },
  organizations: [organization],
  platformRoles: [],
  pendingInvitationCount: 0,
}
const member: MemberDto = {
  user: { id: 'owner', displayName: '관리자', email: 'owner@example.com' },
  roles: ['admin'],
  joinedAt: '2026-09-01T00:00:00.000Z',
  isSelf: true,
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  mocks.useAuth.mockReturnValue({ isLoaded: true, isSignedIn: true })
})

describe('OrganizationSettingsClient', () => {
  it('현재 조직의 구성원과 초대를 조회하고, 그 조직에 초대를 만든다', async () => {
    mocks.request.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (path === '/api/me') return me
      if (path.startsWith('/api/organizations/organization-one/members?'))
        return { items: [member], nextCursor: null }
      if (path.startsWith('/api/organizations/organization-one/invitations?'))
        return { items: [], nextCursor: null }
      if (path.startsWith('/api/organizations/organization-one/calculation-failures?'))
        return { items: [], nextCursor: null }
      if (path === '/api/organizations/organization-one/invitations' && options?.method === 'POST')
        return { id: 'invitation-one' }
      throw new Error(`예상하지 못한 경로: ${path}`)
    })
    render(<OrganizationSettingsClient />)
    expect(await screen.findByRole('table', { name: '구성원' })).toBeInTheDocument()
    expect(mocks.request).toHaveBeenCalledWith(
      '/api/organizations/organization-one/calculation-failures?limit=100',
    )
    fireEvent.click(screen.getByRole('tab', { name: '초대' }))
    const panel = screen.getByRole('tabpanel', { name: '초대' })
    fireEvent.change(within(panel).getByRole('textbox', { name: '이메일' }), {
      target: { value: 'new@example.com' },
    })
    fireEvent.click(within(panel).getByRole('checkbox', { name: '조회자' }))
    fireEvent.click(within(panel).getByRole('button', { name: '초대 만들기' }))
    await waitFor(() =>
      expect(mocks.request).toHaveBeenCalledWith(
        '/api/organizations/organization-one/invitations',
        {
          method: 'POST',
          body: { email: 'new@example.com', roles: ['viewer'] },
        },
      ),
    )
  })

  it('관리 권한이 없으면 구성원과 초대 API를 요청하지 않는다', async () => {
    mocks.request.mockResolvedValue({
      ...me,
      organizations: [{ ...organization, roles: ['viewer'], permissions: ['project.read'] }],
    })
    render(<OrganizationSettingsClient />)
    expect(
      await screen.findByText(
        '조직 설정은 관리자 역할이 있는 구성원만 사용할 수 있다. 현재 역할: 조회자',
      ),
    ).toBeVisible()
    expect(mocks.request).toHaveBeenCalledWith('/api/me')
    expect(mocks.request).toHaveBeenCalledTimes(1)
  })
})
