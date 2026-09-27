import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { MeDto, OrganizationSummary } from '@/application/platform/dtos/me'
import type { InvitationDto } from '@/application/platform/dtos/organizations'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import { AccountScreen } from '@/presentation/components/platform/account-screen'

const FIRST_ID = '00000000-0000-4000-8000-000000000201'
const SECOND_ID = '00000000-0000-4000-8000-000000000202'
const INVITATION_ID = '00000000-0000-4000-8000-000000000301'

const organizations: readonly OrganizationSummary[] = [
  {
    id: FIRST_ID,
    name: '첫 조직',
    kind: 'personal',
    roles: ['admin'],
    permissions: ['project.read', 'scenario.write', 'budget.approve', 'membership.manage'],
    memberCount: 1,
    joinedAt: '2026-09-01T09:00:00.000Z',
    createdAt: '2026-09-01T09:00:00.000Z',
  },
  {
    id: SECOND_ID,
    name: '두 번째 조직',
    kind: 'team',
    roles: ['editor'],
    permissions: ['project.read', 'scenario.write'],
    memberCount: 3,
    joinedAt: '2026-09-02T09:00:00.000Z',
    createdAt: '2026-09-01T09:00:00.000Z',
  },
]

const me: MeDto = {
  provisioned: true,
  user: {
    id: '00000000-0000-4000-8000-000000000101',
    email: 'owner@example.com',
    displayName: '관리자',
  },
  organizations,
  platformRoles: [],
  pendingInvitationCount: 1,
}

const invitations: readonly InvitationDto[] = [
  {
    id: INVITATION_ID,
    organization: { id: '00000000-0000-4000-8000-000000000203', name: '초대한 조직' },
    email: 'owner@example.com',
    roles: ['viewer'],
    status: 'pending',
    invitedBy: { id: '00000000-0000-4000-8000-000000000102', displayName: '초대한 사람' },
    createdAt: '2026-09-03T09:00:00.000Z',
    expiresAt: '2026-09-10T09:00:00.000Z',
  },
]

function renderAccount(overrides: Partial<Parameters<typeof AccountScreen>[0]> = {}) {
  const callbacks = {
    onSelectOrganization: vi.fn(),
    onAcceptInvitation: vi.fn().mockResolvedValue(organizations[1]),
    onDeclineInvitation: vi.fn().mockResolvedValue(undefined),
    onLeaveOrganization: vi.fn().mockResolvedValue(undefined),
    onOpenClerkProfile: vi.fn(),
    onSignOut: vi.fn(),
  }
  render(
    <AccountScreen
      me={me}
      invitations={invitations}
      currentOrganizationId={FIRST_ID}
      lastAdminOrganizationIds={[FIRST_ID]}
      {...callbacks}
      {...overrides}
    />,
  )
  return callbacks
}

describe('내 계정 화면', () => {
  it('소속 조직 표에 조직, 종류, 역할, 가입 시각, 현재 조직 선택을 표시한다', async () => {
    const callbacks = renderAccount()
    const table = screen.getByRole('table', { name: '소속 조직' })
    expect(within(table).getByText('첫 조직')).toBeInTheDocument()
    expect(within(table).getByText('개인')).toBeInTheDocument()
    expect(within(table).getByText('관리자')).toBeInTheDocument()
    expect(within(table).getByText('두 번째 조직')).toBeInTheDocument()
    expect(within(table).getByText('팀')).toBeInTheDocument()
    expect(within(table).getByText('편집자')).toBeInTheDocument()
    expect(within(table).getAllByText(/2026/).length).toBeGreaterThan(0)
    expect(screen.getByRole('radio', { name: '첫 조직을 현재 조직으로 선택' })).toBeChecked()
    await userEvent.click(screen.getByRole('radio', { name: '두 번째 조직을 현재 조직으로 선택' }))
    expect(callbacks.onSelectOrganization).toHaveBeenCalledWith(SECOND_ID)
  })

  it('받은 초대가 없으면, 안내 문구를 표시한다', () => {
    renderAccount({ invitations: [] })
    expect(screen.getByText('받은 초대가 없다.')).toBeInTheDocument()
    expect(screen.getByText('초대받은 이메일로 로그인해야 초대가 표시된다.')).toBeInTheDocument()
  })

  it('마지막 관리자의 탈퇴 버튼은 비활성화하고, 이유를 표시한다', () => {
    renderAccount()
    const table = screen.getByRole('table', { name: '소속 조직' })
    const row = within(table).getByRole('row', { name: /첫 조직/ })
    expect(within(row).getByRole('button', { name: '탈퇴' })).toBeDisabled()
    expect(
      within(row).getByText('다른 구성원에게 관리자 역할을 먼저 부여한다.'),
    ).toBeInTheDocument()
  })

  it('초대 수락이 실패하면, 오류를 초대 행에 표시하고 목록을 유지한다', async () => {
    const accept = vi.fn().mockRejectedValue(
      new PlatformApiError(403, {
        code: 'INVITATION_EMAIL_MISMATCH',
        message: '초대받은 이메일 주소로 로그인한 뒤 수락한다.',
      }),
    )
    renderAccount({ onAcceptInvitation: accept })
    const table = screen.getByRole('table', { name: '받은 초대' })
    await userEvent.click(within(table).getByRole('button', { name: '수락' }))
    expect(await within(table).findByRole('alert')).toHaveTextContent(
      '초대받은 이메일 주소로 로그인한 뒤 수락한다.',
    )
    expect(within(table).getByText('초대한 조직')).toBeInTheDocument()
  })
})
