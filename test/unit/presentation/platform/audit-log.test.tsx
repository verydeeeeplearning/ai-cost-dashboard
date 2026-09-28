import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MeDto } from '@/application/platform/dtos/me'
import type { AuditEventView } from '@/application/platform/use-cases/organizations/list-audit-events'
import { ACTIVITY_ACTIONS } from '@/application/platform/dtos/activity'
import { AuditLog } from '@/presentation/components/platform/audit-log'
import { AUDIT_ACTION_LABELS } from '@/presentation/copy'
import { AuditLogClient } from '@/app/settings/audit/audit-log-client'

const mocks = vi.hoisted(() => ({ request: vi.fn(), useAuth: vi.fn() }))
const api = { request: mocks.request }
vi.mock('@clerk/nextjs', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/app/platform-services', () => ({ usePlatformApiClient: () => api }))

const me: MeDto = {
  provisioned: true,
  user: { id: 'owner', email: 'owner@example.com', displayName: '관리자' },
  organizations: [
    {
      id: 'organization-one',
      name: '연구 조직',
      kind: 'team',
      roles: ['admin'],
      permissions: ['membership.manage'],
      memberCount: 1,
      joinedAt: '2026-09-01T00:00:00.000Z',
      createdAt: '2026-09-01T00:00:00.000Z',
    },
  ],
  platformRoles: [],
  pendingInvitationCount: 0,
}
const event: AuditEventView = {
  id: '1',
  action: 'membership.roles_changed',
  actor: { kind: 'user', user: { id: 'deleted', displayName: null, isDeleted: true } },
  target: { type: 'membership', id: 'organization-one:member', label: '편집자' },
  beforeRevisionId: null,
  afterRevisionId: null,
  reason: '역할을 조정했다.',
  details: {},
  requestId: 'request-one',
  occurredAt: '2026-09-01T00:00:00.000Z',
  origin: 'audit',
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  mocks.useAuth.mockReturnValue({ isLoaded: true, isSignedIn: true })
})

describe('AuditLog', () => {
  it('모든 감사 동작에 한국어 문구가 있다', () => {
    expect(Object.keys(AUDIT_ACTION_LABELS).sort()).toEqual([...ACTIVITY_ACTIONS].sort())
    for (const label of Object.values(AUDIT_ACTION_LABELS)) {
      expect(label).toMatch(/[가-힣]/)
    }
  })

  it('삭제된 행위자를 삭제된 사용자로 표시한다', () => {
    render(
      <AuditLog
        organizationName="연구 조직"
        items={[event]}
        members={[]}
        nextCursor={null}
        loading={false}
        onApplyFilters={vi.fn()}
        onLoadMore={vi.fn()}
      />,
    )
    const table = screen.getByRole('table', { name: '감사 기록' })
    expect(within(table).getByText('삭제된 사용자')).toBeInTheDocument()
    expect(within(table).getByText('역할 변경')).toBeInTheDocument()
  })
})

describe('AuditLogClient', () => {
  it('다음 50개를 커서로 읽고, 조건을 바꾸면 첫 페이지부터 다시 불러온다', async () => {
    mocks.request.mockImplementation(async (path: string) => {
      if (path === '/api/me') return me
      if (path.startsWith('/api/organizations/organization-one/members?')) {
        return { items: [], nextCursor: null }
      }
      if (path.includes('/audit-events?')) {
        if (path.includes('cursor=next-page'))
          return { items: [{ ...event, id: '2' }], nextCursor: null }
        if (path.includes('action=membership')) return { items: [], nextCursor: null }
        return { items: [event], nextCursor: 'next-page' }
      }
      throw new Error(`예상하지 못한 경로: ${path}`)
    })
    render(<AuditLogClient />)
    const table = await screen.findByRole('table', { name: '감사 기록' })
    expect(within(table).getAllByRole('row')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: '다음 50개 보기' }))
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(3))
    expect(mocks.request).toHaveBeenCalledWith(
      '/api/organizations/organization-one/audit-events?limit=50&cursor=next-page',
    )
    fireEvent.change(screen.getByRole('combobox', { name: '동작 묶음' }), {
      target: { value: 'membership' },
    })
    fireEvent.click(screen.getByRole('button', { name: '조건 적용' }))
    await waitFor(() => expect(screen.getByText('조건에 맞는 기록이 없다.')).toBeVisible())
    expect(mocks.request).toHaveBeenCalledWith(
      '/api/organizations/organization-one/audit-events?limit=50&action=membership',
    )
  })

  it('다음 쪽 조회가 실패해도 기존 기록과 조건 입력을 유지한다', async () => {
    mocks.request.mockImplementation(async (path: string) => {
      if (path === '/api/me') return me
      if (path.startsWith('/api/organizations/organization-one/members?')) {
        return { items: [], nextCursor: null }
      }
      if (path.includes('cursor=next-page')) throw new Error('일시적인 조회 실패')
      if (path.includes('/audit-events?')) return { items: [event], nextCursor: 'next-page' }
      throw new Error(`예상하지 못한 경로: ${path}`)
    })
    render(<AuditLogClient />)
    expect(await screen.findByRole('table', { name: '감사 기록' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '다음 50개 보기' }))
    expect(await screen.findByRole('alert')).toBeVisible()
    expect(screen.getByRole('table', { name: '감사 기록' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '다음 50개 보기' })).toBeEnabled()
  })

  it('관리 권한이 없으면 감사 기록 API를 요청하지 않는다', async () => {
    mocks.request.mockResolvedValue({
      ...me,
      organizations: [{ ...me.organizations[0], roles: ['viewer'], permissions: ['project.read'] }],
    })
    render(<AuditLogClient />)
    expect(
      await screen.findByText('감사 기록은 관리자 역할이 있는 구성원만 볼 수 있다.'),
    ).toBeVisible()
    expect(mocks.request).toHaveBeenCalledTimes(1)
  })
})
