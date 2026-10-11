import { describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { DecisionHomeClient } from '@/app/enterprise/decision-home-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { decisionHomeFixture, decisionHomeDetail } from '../../../support/decision-home-screen'
import { decisionAnalysisGraphsFixture } from '../../../support/decision-analysis-graphs'
vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a {...props}>{children}</a>
  ),
}))
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
async function setupHome(statuses: number[] = [], race = false, canManage = true) {
  const home = decisionHomeFixture()
  let current = decisionHomeDetail(home),
    sequence = 0
  const bodies: Record<string, unknown>[] = [],
    keys: (string | null)[] = [],
    reads: string[] = []
  const fetcher = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const path = String(url)
    reads.push(path)
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body))
      bodies.push(body)
      keys.push(new Headers(init.headers).get('Idempotency-Key'))
      const status = statuses.shift()
      if (status) {
        if (status === 409)
          current = {
            ...current,
            item: {
              ...current.item,
              revisionId: '11111111-1111-4111-8111-000000009099',
              generation: 2,
            },
          }
        return json(
          {
            code:
              status === 409
                ? 'STALE_REVISION'
                : status === 403
                  ? 'FORBIDDEN'
                  : status === 404
                    ? 'NOT_FOUND'
                    : 'INTERNAL_ERROR',
          },
          status,
        )
      }
      sequence++
      const command = body.command
      const changes: Partial<typeof current.item> =
        command.kind === 'assign'
          ? {
              ownerRole: command.ownerRole,
              assigneeUserId: command.assigneeUserId,
              assignmentStatus: command.assigneeUserId ? 'assigned' : 'role_unassigned',
            }
          : command.kind === 'due'
            ? { dueAt: command.dueAt }
            : command.kind === 'defer'
              ? { state: 'waiting', deferUntil: command.deferUntil }
              : { state: command.state }
      current = {
        ...current,
        item: {
          ...current.item,
          ...changes,
          reason: body.reason,
          revisionId: `11111111-1111-4111-8111-${String(9000 + sequence).padStart(12, '0')}`,
          generation: current.item.generation + 1,
        },
      }
      const posted = structuredClone(current)
      if (race)
        current = {
          ...current,
          item: {
            ...current.item,
            revisionId: '11111111-1111-4111-8111-000000009200',
            generation: current.item.generation + 1,
            reason: '다른 담당자의 변경',
          },
        }
      return json(posted, 201)
    }
    if (path.includes('/views/decision-home')) {
      const filter = new URL(path, 'http://fixture.local').searchParams.get('filter')
      return json({
        ...home,
        workItems: {
          ...home.workItems,
          items: filter === 'overdue' ? [current.item] : [current.item, home.workItems.items[1]!],
        },
      })
    }
    return json(current)
  })
  const api = new PlatformApiClient({ getToken: async () => 'demo', fetcher })
  render(
    <DecisionHomeClient
      api={api}
      scope={home.context}
      identityKey="session"
      canManage={canManage}
    />,
  )
  await screen.findByRole('table', { name: '우선 작업' })
  fireEvent.click(screen.getByRole('button', { name: '청구 정정 확인' }))
  await screen.findByLabelText('변경 이유')
  return { home, bodies, keys, reads, fetcher }
}
describe('결정할 일의 서버 목록과 변경', () => {
  it('그래프 근거의 현재 조회가 거부되면 이전 금액과 작업도 지웁니다', async () => {
    const base = decisionHomeFixture(),
      docs = await decisionAnalysisGraphsFixture()
    const item = base.workItems.items[0]!,
      link = base.caseLinks[item.workItemId]!
    const home = {
      ...base,
      trend: {
        status: 'available' as const,
        scope: 'linked_work_item' as const,
        workItemId: item.workItemId,
        jobId: '11111111-1111-4111-8111-000000000990',
        link,
        document: docs.costGraphs,
      },
    }
    const api = new PlatformApiClient({
      getToken: async () => 'demo',
      fetcher: vi.fn(async (path) =>
        String(path).includes('/analysis-jobs/')
          ? json({ code: 'FINGERPRINT_CHANGED' }, 409)
          : json(home),
      ),
    })
    render(
      <DecisionHomeClient api={api} scope={home.context} identityKey="graph-session" canManage />,
    )
    await screen.findByRole('region', { name: '비용 추이' })
    fireEvent.click(screen.getByRole('button', { name: '관측 청구 비용 근거' }))
    await screen.findByText(/작업 자료와 초안을 지웠습니다/)
    expect(screen.queryByRole('region', { name: '비용 추이' })).toBeNull()
    expect(screen.queryByRole('table', { name: '우선 작업' })).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('서버 순서와 권한 범위를 표시하고 같은 고정 안건으로 이동합니다', async () => {
    const home = decisionHomeFixture(),
      api = new PlatformApiClient({
        getToken: async () => 'demo',
        fetcher: vi.fn(async () => json(home)),
      })
    render(<DecisionHomeClient api={api} scope={home.context} identityKey="session" canManage />)
    await screen.findByRole('table', { name: '우선 작업' })
    const rows = screen.getAllByRole('row')
    expect(rows[1]!.textContent).toContain('청구 정정 확인')
    expect(rows[2]!.textContent).toContain('품질 근거 확인')
    expect(screen.getByRole('link', { name: '상담 지원 구성 검토 안건 열기' })).toHaveAttribute(
      'href',
      home.caseLinks[home.workItems.items[0]!.workItemId]!.href,
    )
    expect(screen.getByText(/일부 범위/)).toBeTruthy()
    expect(screen.getByText(/비용 추이 미확인/)).toBeTruthy()
    expect(screen.queryAllByRole('spinbutton')).toHaveLength(0)
  })
  it('서버 필터를 요청하고 KST 기한을 기대 개정과 UTC로 저장한 뒤 서버에서 확인합니다', async () => {
    const f = await setupHome()
    fireEvent.change(screen.getByLabelText('변경할 항목'), { target: { value: 'due' } })
    fireEvent.change(screen.getByLabelText('기한 (서울 시간)'), {
      target: { value: '2026-10-12T10:30' },
    })
    fireEvent.change(screen.getByLabelText('변경 이유'), { target: { value: '자료 확인 일정' } })
    fireEvent.click(screen.getByRole('button', { name: '변경 저장' }))
    await screen.findByText(/변경한 개정을 서버에서 확인/)
    expect(f.bodies[0]).toMatchObject({
      dataMode: 'demo',
      expectedRevisionId: f.home.workItems.items[0]!.revisionId,
      expectedGeneration: 1,
      reason: '자료 확인 일정',
      command: { kind: 'due', dueAt: '2026-10-12T01:30:00.000Z' },
    })
    expect(f.bodies[0]).not.toHaveProperty('actor')
    expect(f.bodies[0]).not.toHaveProperty('priority')
    fireEvent.click(screen.getByRole('button', { name: /^기한 경과/ }))
    await waitFor(() => expect(f.reads.some((path) => path.includes('filter=overdue'))).toBe(true))
    await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(2))
  })
  it('500 응답 유실은 같은 body와 키를 재사용하고 다른 초안이나 중복 변경을 막습니다', async () => {
    const f = await setupHome([500])
    fireEvent.change(screen.getByLabelText('담당 역할'), { target: { value: 'editor' } })
    fireEvent.change(screen.getByLabelText('담당 개인'), {
      target: { value: f.home.workItems.assigneeOptions.users[0]!.userId },
    })
    fireEvent.change(screen.getByLabelText('변경 이유'), { target: { value: '검토 담당 배정' } })
    const button = screen.getByRole('button', { name: '변경 저장' })
    fireEvent.click(button)
    fireEvent.click(button)
    await screen.findByText(/변경 결과를 확인하지 못했습니다/)
    expect(f.bodies).toHaveLength(1)
    expect(screen.getByLabelText('변경 이유')).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: '같은 변경 요청 다시 확인' }))
    await screen.findByText(/변경한 개정을 서버에서 확인/)
    expect(f.keys[0]).toBeTruthy()
    expect(f.keys[0]).toBe(f.keys[1])
    expect(f.bodies[0]).toEqual(f.bodies[1])
  })
  it('409 초안을 보존하며 명시 재조회 뒤 최신 CAS로만 저장합니다', async () => {
    const f = await setupHome([409])
    fireEvent.change(screen.getByLabelText('변경할 항목'), { target: { value: 'due' } })
    fireEvent.change(screen.getByLabelText('기한 (서울 시간)'), {
      target: { value: '2026-10-12T10:30' },
    })
    fireEvent.change(screen.getByLabelText('변경 이유'), { target: { value: '보존할 일정 초안' } })
    fireEvent.click(screen.getByRole('button', { name: '변경 저장' }))
    await screen.findByText('초안을 보존했습니다')
    expect(screen.getByLabelText('변경 이유')).toHaveValue('보존할 일정 초안')
    expect(screen.getByRole('button', { name: '변경 저장' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: '현재 작업 다시 조회' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '변경 저장' })).not.toBeDisabled(),
    )
    fireEvent.click(screen.getByRole('button', { name: '변경 저장' }))
    await screen.findByText(/변경한 개정을 서버에서 확인/)
    expect(f.bodies[1]).toMatchObject({
      expectedGeneration: 2,
      expectedRevisionId: '11111111-1111-4111-8111-000000009099',
      reason: '보존할 일정 초안',
    })
  })
  it('POST 뒤 다른 개정이 보이면 무한 재시도 대신 충돌과 보존한 초안을 표시합니다', async () => {
    const f = await setupHome([], true)
    fireEvent.change(screen.getByLabelText('변경 이유'), { target: { value: '배정 확인 초안' } })
    fireEvent.click(screen.getByRole('button', { name: '변경 저장' }))
    await screen.findByText(/변경 응답 뒤 현재 작업이 다시 변경/)
    expect(screen.getByLabelText('변경 이유')).toHaveValue('배정 확인 초안')
    expect(screen.getByRole('button', { name: '변경 저장' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: '같은 변경 요청 다시 확인' })).toBeNull()
    expect(f.bodies).toHaveLength(1)
  })
  it.each([403, 404])('권리 또는 대상 회수(%s) 후 목록과 변경 초안을 지웁니다', async (status) => {
    await setupHome([status])
    fireEvent.change(screen.getByLabelText('변경 이유'), {
      target: { value: '권한으로 보호한 초안' },
    })
    fireEvent.click(screen.getByRole('button', { name: '변경 저장' }))
    await screen.findByText(/작업 자료와 초안을 지웠습니다/)
    expect(screen.queryByRole('table', { name: '우선 작업' })).toBeNull()
    expect(screen.queryByLabelText('변경 이유')).toBeNull()
  })
  it('보류는 미래 해제 시각을 포함하고 재개 상태는 별도 명령으로 저장합니다', async () => {
    const f = await setupHome()
    fireEvent.change(screen.getByLabelText('변경할 항목'), { target: { value: 'defer' } })
    fireEvent.change(screen.getByLabelText('보류 해제 시각 (서울 시간)'), {
      target: { value: '2026-10-14T12:30' },
    })
    fireEvent.change(screen.getByLabelText('변경 이유'), {
      target: { value: '자료 도착까지 보류' },
    })
    fireEvent.click(screen.getByRole('button', { name: '변경 저장' }))
    await screen.findByText(/변경한 개정을 서버에서 확인/)
    expect(f.bodies[0]).toMatchObject({
      command: { kind: 'defer', deferUntil: '2026-10-14T03:30:00.000Z' },
    })
    fireEvent.change(screen.getByLabelText('변경할 항목'), { target: { value: 'state' } })
    fireEvent.change(screen.getByLabelText('변경할 상태'), { target: { value: 'in_progress' } })
    fireEvent.change(screen.getByLabelText('변경 이유'), {
      target: { value: '자료 확인을 재개합니다' },
    })
    fireEvent.click(screen.getByRole('button', { name: '변경 저장' }))
    await waitFor(() => expect(f.bodies).toHaveLength(2))
    await waitFor(() => expect(screen.getByLabelText('변경 이유')).toHaveValue(''))
    expect(f.bodies[1]).toMatchObject({
      expectedGeneration: 2,
      command: { kind: 'state', state: 'in_progress' },
    })
  })
  it('별도 변경 권한이 없는 사용자는 현재 작업을 읽어도 저장할 수 없습니다', async () => {
    const f = await setupHome([], false, false)
    expect(screen.getByLabelText('변경 이유')).toBeDisabled()
    expect(screen.getByRole('button', { name: '변경 저장' })).toBeDisabled()
    expect(f.bodies).toHaveLength(0)
  })
  it('빈 목록을 사례나 전사 0원 합계로 채우지 않습니다', async () => {
    const original = decisionHomeFixture(),
      home = {
        ...original,
        caseLinks: {},
        workItems: {
          ...original.workItems,
          items: [],
          summary: { ...original.workItems.summary, all: 0, mine: 0, unassigned: 0, overdue: 0 },
        },
      }
    const api = new PlatformApiClient({
      getToken: async () => 'demo',
      fetcher: vi.fn(async () => json(home)),
    })
    render(<DecisionHomeClient api={api} scope={home.context} identityKey="session" canManage />)
    await screen.findByText('현재 조건에서 조회 가능한 작업이 없습니다.')
    expect(screen.queryByRole('table', { name: '우선 작업' })).toBeNull()
    expect(screen.queryByText('청구 정정 확인')).toBeNull()
    expect(screen.queryByText(/0 KRW|0원/)).toBeNull()
  })
  it('세션 전환 뒤 늦게 도착한 이전 목록을 표시하지 않습니다', async () => {
    const home = decisionHomeFixture()
    let release: (value: Response) => void = () => {}
    let count = 0
    const api = new PlatformApiClient({
      getToken: async () => 'demo',
      fetcher: vi.fn(async () =>
        ++count === 1
          ? new Promise<Response>((resolve) => {
              release = resolve
            })
          : json({ ...home, workItems: { ...home.workItems, items: [] } }),
      ),
    })
    const rendered = render(
      <DecisionHomeClient api={api} scope={home.context} identityKey="old" canManage />,
    )
    await waitFor(() => expect(count).toBe(1))
    rendered.rerender(
      <DecisionHomeClient api={api} scope={home.context} identityKey="new" canManage />,
    )
    await screen.findByText('현재 조건에서 조회 가능한 작업이 없습니다.')
    release(json(home))
    await waitFor(() => expect(screen.queryByText('청구 정정 확인')).toBeNull())
  })
  it.each([409, 422])(
    '읽기 검증 불일치(%s)는 이전 목록과 민감한 초안을 지웁니다',
    async (status) => {
      const f = await setupHome()
      fireEvent.change(screen.getByLabelText('변경 이유'), {
        target: { value: '현재 범위의 민감한 초안' },
      })
      f.fetcher.mockImplementationOnce(async () =>
        json({ code: status === 409 ? 'FINGERPRINT_CHANGED' : 'VALIDATION_REQUIRED' }, status),
      )
      fireEvent.click(screen.getByRole('button', { name: '목록 다시 조회' }))
      await screen.findByRole('alert')
      expect(screen.queryByRole('table', { name: '우선 작업' })).toBeNull()
      expect(screen.queryByLabelText('변경 이유')).toBeNull()
      expect(screen.queryByText('청구 정정 확인')).toBeNull()
      expect(f.bodies).toHaveLength(0)
    },
  )

  it('POST 성공 뒤 후속 GET의 409는 POST 충돌과 달리 캐시와 민감한 초안을 지웁니다', async () => {
    const f = await setupHome()
    const original = f.fetcher.getMockImplementation()!
    f.fetcher.mockImplementationOnce(async (url, init) => {
      const response = await original(url, init)
      f.fetcher.mockImplementationOnce(async () => json({ code: 'COMPARISON_SCOPE_MISMATCH' }, 409))
      return response
    })
    fireEvent.change(screen.getByLabelText('변경 이유'), {
      target: { value: '후속 조회로 보호할 초안' },
    })
    fireEvent.click(screen.getByRole('button', { name: '변경 저장' }))
    await screen.findByRole('alert')
    expect(f.bodies).toHaveLength(1)
    expect(screen.queryByRole('table', { name: '우선 작업' })).toBeNull()
    expect(screen.queryByLabelText('변경 이유')).toBeNull()
    expect(screen.queryByRole('button', { name: '같은 변경 요청 다시 확인' })).toBeNull()
  })
})
