import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { OrganizationSummary } from '@/application/platform/dtos/me'
import type { MemberDto } from '@/application/platform/use-cases/organizations/list-members'
import { OrganizationSettings } from '@/presentation/components/platform/organization-settings'
import { platformProjectViews } from '../../../support/platform-project-views'

const organization: OrganizationSummary = {
  id: 'organization-one',
  name: '연구 조직',
  kind: 'team',
  roles: ['admin'],
  permissions: ['project.read', 'membership.manage'],
  memberCount: 2,
  joinedAt: '2026-09-01T00:00:00.000Z',
  createdAt: '2026-08-01T00:00:00.000Z',
}
const members: MemberDto[] = [
  {
    user: { id: 'owner', displayName: '관리자', email: 'owner@example.com' },
    roles: ['admin'],
    joinedAt: '2026-09-01T00:00:00.000Z',
    isSelf: true,
  },
  {
    user: { id: 'editor', displayName: '편집자', email: 'editor@example.com' },
    roles: ['editor'],
    joinedAt: '2026-09-02T00:00:00.000Z',
    isSelf: false,
  },
]

function props() {
  return {
    organization,
    members,
    invitations: [],
    onChangeRoles: vi.fn(async () => undefined),
    onRemoveMember: vi.fn(async () => undefined),
    onInvite: vi.fn(async () => undefined),
    onRevokeInvitation: vi.fn(async () => undefined),
    onRename: vi.fn(async () => undefined),
    onCopyServiceUrl: vi.fn(async () => undefined),
  }
}

describe('OrganizationSettings', () => {
  it('화살표 키로 공개 링크를 포함한 탭 5개를 이동한다', () => {
    render(<OrganizationSettings {...props()} />)
    const tabs = screen.getByRole('tablist', { name: '조직 설정' })
    expect(within(tabs).getAllByRole('tab')).toHaveLength(5)
    expect(within(tabs).getByRole('tab', { name: '계산 실패' })).toBeInTheDocument()
    expect(within(tabs).getByRole('tab', { name: '공개 링크' })).toBeInTheDocument()
    fireEvent.keyDown(within(tabs).getByRole('tab', { name: '구성원' }), { key: 'ArrowRight' })
    expect(within(tabs).getByRole('tab', { name: '초대' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tabpanel', { name: '초대' })).toBeVisible()
    fireEvent.keyDown(within(tabs).getByRole('tab', { name: '초대' }), { key: 'ArrowRight' })
    expect(within(tabs).getByRole('tab', { name: '공개 링크' })).toHaveFocus()
    fireEvent.keyDown(within(tabs).getByRole('tab', { name: '공개 링크' }), { key: 'ArrowRight' })
    expect(within(tabs).getByRole('tab', { name: '계산 실패' })).toHaveFocus()
    fireEvent.keyDown(within(tabs).getByRole('tab', { name: '계산 실패' }), { key: 'ArrowRight' })
    expect(within(tabs).getByRole('tab', { name: '조직 정보' })).toHaveFocus()
  })

  it('환율 탭 내용이 있으면 공개 링크 다음에 환율 탭을 표시하고, 선택하면 내용을 표시한다(2C 6-4)', () => {
    // Arrange
    render(<OrganizationSettings {...props()} exchangeRates={<p>조직 환율 내용</p>} />)
    const tabs = screen.getByRole('tablist', { name: '조직 설정' })

    // Act
    fireEvent.click(within(tabs).getByRole('tab', { name: '환율' }))

    // Assert
    expect(
      within(tabs)
        .getAllByRole('tab')
        .map(({ textContent }) => textContent),
    ).toEqual(['구성원', '초대', '공개 링크', '환율', '계산 실패', '조직 정보'])
    expect(screen.getByRole('tabpanel', { name: '환율' })).toHaveTextContent('조직 환율 내용')
  })

  it('계산 실패 탭은 코드의 한국어 설명과 개정 이력 링크를 표시한다', async () => {
    const f = await platformProjectViews()
    render(
      <OrganizationSettings
        {...props()}
        calculationFailures={[
          {
            run: { ...f.run, status: 'failed', failureCode: 'PREPARE_ERROR' },
            project: f.project,
            scenario: f.scenario,
            revision: f.revision,
          },
        ]}
      />,
    )
    fireEvent.click(screen.getByRole('tab', { name: '계산 실패' }))
    expect(screen.getByText('계산 입력과 기준정보를 준비하지 못했다.')).toBeVisible()
    expect(screen.getByRole('link', { name: '시나리오 열기' })).toHaveAttribute(
      'href',
      `/projects/${f.project.id}/scenarios/${f.scenario.id}?revision=${f.revision.id}`,
    )
  })

  it('역할 변경 창에 권한 설명을 표시하고, 마지막 관리자 역할 제거를 막는다', () => {
    const services = props()
    render(<OrganizationSettings {...services} />)
    const row = screen.getByRole('row', { name: /관리자/ })
    fireEvent.click(within(row).getByRole('button', { name: '역할 변경' }))
    const dialog = screen.getByRole('dialog', { name: '역할 변경' })
    expect(within(dialog).getByText('프로젝트를 조회한다.')).toBeInTheDocument()
    expect(within(dialog).getByText('조직의 모든 권한을 가진다.')).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('checkbox', { name: '관리자' }))
    expect(within(dialog).getByText('다른 구성원에게 관리자 역할을 먼저 부여한다.')).toBeVisible()
    expect(within(dialog).getByRole('button', { name: '저장' })).toBeDisabled()
    expect(services.onChangeRoles).not.toHaveBeenCalled()
  })

  it('초대 양식은 이메일과 역할을 확인한 뒤 요청한다', () => {
    const services = props()
    render(<OrganizationSettings {...services} />)
    fireEvent.click(screen.getByRole('tab', { name: '초대' }))
    const panel = screen.getByRole('tabpanel', { name: '초대' })
    fireEvent.change(within(panel).getByRole('textbox', { name: '이메일' }), {
      target: { value: '잘못된 주소' },
    })
    fireEvent.click(within(panel).getByRole('button', { name: '초대 만들기' }))
    expect(within(panel).getByText('이메일 형식을 확인한다.')).toBeVisible()
    expect(services.onInvite).not.toHaveBeenCalled()
    fireEvent.change(within(panel).getByRole('textbox', { name: '이메일' }), {
      target: { value: 'new@example.com' },
    })
    fireEvent.click(within(panel).getByRole('button', { name: '초대 만들기' }))
    expect(within(panel).getByText('역할을 하나 이상 선택한다.')).toBeVisible()
    expect(services.onInvite).not.toHaveBeenCalled()
  })

  it('관리자가 아닌 구성원에게 탭 대신 현재 역할을 안내한다', () => {
    render(
      <OrganizationSettings
        {...props()}
        organization={{
          ...organization,
          roles: ['editor'],
          permissions: ['project.read', 'scenario.write'],
        }}
      />,
    )
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    expect(
      screen.getByText('조직 설정은 관리자 역할이 있는 구성원만 사용할 수 있다. 현재 역할: 편집자'),
    ).toBeVisible()
  })

  it('구성원 제거는 확인 창의 확인을 누른 뒤에만 요청한다', async () => {
    const services = props()
    render(<OrganizationSettings {...services} />)
    const row = screen.getByRole('row', { name: /편집자/ })
    fireEvent.click(within(row).getByRole('button', { name: '제거' }))
    const dialog = screen.getByRole('alertdialog', { name: '구성원 제거' })
    expect(within(dialog).getByRole('button', { name: '취소' })).toHaveFocus()
    fireEvent.click(within(dialog).getByRole('button', { name: '취소' }))
    expect(services.onRemoveMember).not.toHaveBeenCalled()
    fireEvent.click(within(row).getByRole('button', { name: '제거' }))
    fireEvent.click(screen.getByRole('button', { name: '제거 확인' }))
    await waitFor(() => expect(services.onRemoveMember).toHaveBeenCalledWith('editor'))
  })
})
