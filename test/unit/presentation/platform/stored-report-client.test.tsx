import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { StoredReportClient } from '@/app/calculations/[runId]/report/stored-report-client'
import { BudgetPageClient } from '@/app/projects/[projectId]/budget/budget-page-client'
import { ScenarioPageClient } from '@/app/projects/[projectId]/scenarios/[scenarioId]/scenario-page-client'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import { platformProjectViews } from '../../../support/platform-project-views'
import { platformBudgetViews } from '../../../support/platform-budget-views'

const hooks = vi.hoisted(() => {
  const request = vi.fn()
  return {
    request,
    api: { request },
    ownerId: 'owner',
    organizationId: '',
    permissions: ['budget.approve'],
  }
})
vi.mock('@/app/use-platform-organization', () => ({
  selectPlatformOrganization: vi.fn(),
  usePlatformOrganization: () => ({
    api: hooks.api,
    isLoaded: true,
    isSignedIn: true,
    error: null,
    reload: vi.fn(),
    me: {
      user: { id: hooks.ownerId },
      organizations: [{ id: hooks.organizationId, permissions: hooks.permissions }],
    },
  }),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
beforeEach(() => {
  hooks.request.mockReset()
  hooks.ownerId = 'owner'
  hooks.permissions = ['budget.approve']
})
async function fixture() {
  const f = await platformProjectViews()
  hooks.organizationId = f.project.organizationId
  hooks.request.mockImplementation(async (path: string) =>
    path.endsWith('/report') ? f.storedReport : f.project,
  )
  return { ...f, user: userEvent.setup() }
}

describe('고정 실행의 예산 승인', () => {
  it.each(['고정 보고', '시나리오'] as const)(
    '%s도 승인 충돌 뒤 지연 재조회에서 이전 승인 행동을 숨긴다',
    async (screenName) => {
      const f = await platformProjectViews()
      hooks.organizationId = f.project.organizationId
      let projectReads = 0
      hooks.request.mockImplementation(async (path: string, options?: { method?: string }) => {
        if (options?.method === 'POST')
          throw new PlatformApiError(409, {
            code: 'BASELINE_CONFLICT',
            message: '기준 예산이 바뀌었다.',
          })
        if (path === `/api/projects/${f.project.id}`)
          return ++projectReads === 1 ? f.project : new Promise(() => {})
        if (path.endsWith('/report')) return f.storedReport
        if (path === `/api/scenarios/${f.scenario.id}`)
          return { ...f.scenario, projectId: f.project.id, latestRevision: { id: f.revision.id } }
        if (path.includes('/revisions?')) return { items: [f.revision], nextCursor: null }
        if (path.includes('/revisions/')) return f.revision
        if (path.startsWith('/api/projects?')) return { items: [f.project], nextCursor: null }
        if (path.includes('/public-links')) return { items: [], nextCursor: null }
        return f.calculation
      })
      const user = userEvent.setup()
      render(
        screenName === '고정 보고' ? (
          <StoredReportClient runId={f.run.id} />
        ) : (
          <ScenarioPageClient projectId={f.project.id} scenarioId={f.scenario.id} />
        ),
      )
      const buttonName = screenName === '고정 보고' ? '이 실행으로 예산 승인' : '승인 예산으로 승인'
      if (screenName === '시나리오')
        await user.click(await screen.findByRole('tab', { name: '계산 기록' }))
      await user.click(await screen.findByRole('button', { name: buttonName }))
      await user.type(screen.getByRole('textbox', { name: '사유' }), '검토했다')
      await user.click(screen.getByRole('button', { name: '승인하기' }))
      await user.click(await screen.findByRole('button', { name: '현재 승인 확인' }))
      expect(screen.queryByRole('button', { name: buttonName })).not.toBeInTheDocument()
    },
  )
  it('승인 충돌 뒤 현재 승인을 다시 읽는 동안 이전 실행의 승인 버튼을 숨긴다', async () => {
    const f = await platformBudgetViews()
    hooks.organizationId = f.project.organizationId
    let baselineReads = 0
    hooks.request.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (options?.method === 'POST')
        throw new PlatformApiError(409, {
          code: 'BASELINE_CONFLICT',
          message: '다른 사용자가 승인 예산을 먼저 변경했다.',
        })
      if (path.endsWith('/budget-baselines'))
        return ++baselineReads === 1 ? f.baselines : new Promise(() => {})
      if (path.includes('/comparison')) return f.comparison
      if (path.includes('/revisions')) return { items: [], nextCursor: null }
      return f.project
    })
    const user = userEvent.setup()
    render(<BudgetPageClient projectId={f.project.id} />)
    await user.click(await screen.findByRole('button', { name: '전망을 승인 예산으로 승인' }))
    await user.type(screen.getByRole('textbox', { name: '사유' }), '검토했다')
    await user.click(screen.getByRole('button', { name: '승인하기' }))
    await user.click(await screen.findByRole('button', { name: '현재 승인 확인' }))
    expect(
      screen.queryByRole('button', { name: '전망을 승인 예산으로 승인' }),
    ).not.toBeInTheDocument()
  })
  it('다른 전망을 조회하는 동안 이전 실행의 승인 버튼을 유지하지 않는다', async () => {
    const f = await platformBudgetViews()
    hooks.organizationId = f.project.organizationId
    const run = f.saved.run
    hooks.request.mockImplementation(async (path: string) => {
      if (path.endsWith('/budget-baselines')) return f.baselines
      if (path.includes('runId=new-run')) return new Promise(() => {})
      if (path.includes('/comparison')) return f.comparison
      if (path.includes('/revisions'))
        return {
          items: [
            { ...f.saved.revision, run },
            {
              ...f.saved.revision,
              id: 'another-revision',
              number: 2,
              run: { ...run, id: 'new-run' },
            },
          ],
          nextCursor: null,
        }
      return f.project
    })
    const user = userEvent.setup()
    render(<BudgetPageClient projectId={f.project.id} />)
    await screen.findByRole('table', { name: '승인 예산과 전망' })
    await user.selectOptions(screen.getByRole('combobox', { name: '전망 실행 선택' }), 'new-run')
    expect(
      screen.queryByRole('button', { name: '전망을 승인 예산으로 승인' }),
    ).not.toBeInTheDocument()
    expect(hooks.request.mock.calls.every(([, options]) => options?.method !== 'POST')).toBe(true)
  })
  it('예산 화면의 늦은 승인 응답도 계정을 바꾼 뒤 선택 예산을 덮어쓰지 않는다', async () => {
    const f = await platformBudgetViews()
    hooks.organizationId = f.project.organizationId
    let finish: (value: unknown) => void = () => {
      throw new Error('승인 요청이 없다')
    }
    hooks.request.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (options?.method === 'POST')
        return new Promise((resolve) => {
          finish = resolve
        })
      if (path.endsWith('/budget-baselines')) return f.baselines
      if (path.includes('/comparison')) return f.comparison
      if (path.includes('/revisions')) return { items: [], nextCursor: null }
      return f.project
    })
    const user = userEvent.setup()
    const rendered = render(<BudgetPageClient projectId={f.project.id} />)
    await user.click(await screen.findByRole('button', { name: '전망을 승인 예산으로 승인' }))
    await user.type(screen.getByRole('textbox', { name: '사유' }), '승인')
    await user.click(screen.getByRole('button', { name: '승인하기' }))
    hooks.ownerId = 'next-owner'
    rendered.rerender(<BudgetPageClient projectId={f.project.id} />)
    await screen.findByRole('table', { name: '승인 예산과 전망' })
    const calls = hooks.request.mock.calls.length
    await act(async () => {
      finish({ baseline: { id: 'late-approved' } })
    })
    expect(hooks.request.mock.calls).toHaveLength(calls)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
  it('응답으로 전달한 과거 승인 ID를 조회하고 현재 예산으로 자동 대체하지 않는다', async () => {
    const f = await platformBudgetViews()
    hooks.organizationId = f.project.organizationId
    hooks.request.mockImplementation(async (path: string) => {
      if (path.endsWith('/budget-baselines'))
        return {
          current: { ...f.approved.baseline, id: 'new-current' },
          history: [f.approved.baseline],
        }
      if (path.includes('/comparison')) return f.comparison
      if (path.includes('/revisions')) return { items: [], nextCursor: null }
      return f.project
    })
    render(<BudgetPageClient projectId={f.project.id} initialBaselineId={f.approved.baseline.id} />)
    await screen.findByRole('table', { name: '승인 예산과 전망' })
    expect(hooks.request).toHaveBeenCalledWith(
      `/api/budget-baselines/${f.approved.baseline.id}/comparison`,
    )
    expect(hooks.request).not.toHaveBeenCalledWith('/api/budget-baselines/new-current/comparison')
  })

  it('전달한 승인 ID가 없으면 다른 예산으로 바꾸지 않고 이력 확인을 안내한다', async () => {
    const f = await platformBudgetViews()
    hooks.organizationId = f.project.organizationId
    hooks.request.mockImplementation(async (path: string) =>
      path.endsWith('/budget-baselines') ? f.baselines : f.project,
    )
    render(<BudgetPageClient projectId={f.project.id} initialBaselineId="missing-baseline" />)
    expect(await screen.findByRole('alert')).toHaveTextContent('선택한 승인 예산을 찾을 수 없다.')
    expect(hooks.request.mock.calls.every(([path]) => !path.includes('/comparison'))).toBe(true)
  })
  it.each(['편집자', '미산정'] as const)(
    '승인할 수 없는 상태를 안내한다: %s',
    async (condition) => {
      const f = await fixture()
      if (condition === '편집자') hooks.permissions = ['scenario.write']
      hooks.request.mockImplementation(async (path: string) =>
        path.endsWith('/report')
          ? {
              ...f.storedReport,
              run: {
                ...f.storedReport.run,
                completeness: condition === '미산정' ? 'incomplete' : 'complete',
              },
            }
          : f.project,
      )
      render(<StoredReportClient runId={f.run.id} />)
      await screen.findByRole('heading', { name: '임원 요약' })
      if (condition === '미산정')
        expect(screen.getByRole('button', { name: '이 실행으로 예산 승인' })).toBeDisabled()
      else
        expect(
          screen.queryByRole('button', { name: '이 실행으로 예산 승인' }),
        ).not.toBeInTheDocument()
      expect(hooks.request.mock.calls.every(([, options]) => options?.method !== 'POST')).toBe(true)
    },
  )
  it('확인한 실행·기대 기준·사유로 재시도하고 응답의 예산 ID를 다음 행동에 전달한다', async () => {
    const f = await fixture()
    let attempts = 0
    hooks.request.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (options?.method === 'POST') {
        if (++attempts === 1) throw new TypeError('응답 손실')
        return { baseline: { id: 'approved-from-response' } }
      }
      return path.endsWith('/report') ? f.storedReport : f.project
    })
    render(<StoredReportClient runId={f.run.id} />)
    await f.user.click(await screen.findByRole('button', { name: '이 실행으로 예산 승인' }))
    const dialog = screen.getByRole('dialog', { name: '승인 예산으로 승인' })
    expect(dialog).toHaveTextContent(f.run.id)
    await f.user.type(within(dialog).getByRole('textbox', { name: '사유' }), '같은 실행 검토')
    await f.user.click(within(dialog).getByRole('button', { name: '승인하기' }))
    await within(dialog).findByRole('alert')
    await f.user.click(within(dialog).getByRole('button', { name: '승인하기' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    const posted = hooks.request.mock.calls.filter(([, options]) => options?.method === 'POST')
    expect(posted).toHaveLength(2)
    expect(posted[0]?.[1]).toEqual(posted[1]?.[1])
    expect(posted[0]?.[1].body).toEqual({
      runId: f.run.id,
      reason: '같은 실행 검토',
      expectedCurrentBaselineId: null,
    })
    expect(screen.getByRole('link', { name: '승인 예산 확인' })).toHaveAttribute(
      'href',
      `/projects/${f.project.id}/budget?baselineId=approved-from-response`,
    )
    expect(screen.getByRole('link', { name: '이 예산의 실적 확인' })).toHaveAttribute(
      'href',
      `/projects/${f.project.id}/actuals?baselineId=approved-from-response`,
    )
  })

  it('기준 예산 충돌을 자동 재시도하지 않고 같은 실행을 다시 검토하게 한다', async () => {
    const f = await fixture()
    hooks.request.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (options?.method === 'POST')
        throw new PlatformApiError(409, {
          code: 'BASELINE_CONFLICT',
          message: '현재 승인 예산이 바뀌었다.',
          requestId: 'conflict',
          retryable: false,
        })
      return path.endsWith('/report') ? f.storedReport : f.project
    })
    render(<StoredReportClient runId={f.run.id} />)
    await f.user.click(await screen.findByRole('button', { name: '이 실행으로 예산 승인' }))
    await f.user.type(screen.getByRole('textbox', { name: '사유' }), '승인')
    await f.user.click(screen.getByRole('button', { name: '승인하기' }))
    await screen.findByRole('alert')
    expect(
      hooks.request.mock.calls.filter(([, options]) => options?.method === 'POST'),
    ).toHaveLength(1)
    expect(screen.getByRole('button', { name: '현재 승인 확인' })).toBeInTheDocument()
  })

  it('계정을 전환하면 이전 계정의 늦은 승인 성공을 표시하지 않는다', async () => {
    const f = await fixture()
    let finish: (value: unknown) => void = () => {
      throw new Error('승인 요청이 없다')
    }
    hooks.request.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (options?.method === 'POST')
        return new Promise((resolve) => {
          finish = resolve
        })
      return path.endsWith('/report') ? f.storedReport : f.project
    })
    const rendered = render(<StoredReportClient runId={f.run.id} />)
    await f.user.click(await screen.findByRole('button', { name: '이 실행으로 예산 승인' }))
    await f.user.type(screen.getByRole('textbox', { name: '사유' }), '승인')
    await f.user.click(screen.getByRole('button', { name: '승인하기' }))
    hooks.ownerId = 'another-owner'
    hooks.permissions = []
    rendered.rerender(<StoredReportClient runId={f.run.id} />)
    await screen.findByRole('heading', { name: '임원 요약' })
    await act(async () => {
      finish({ baseline: { id: 'old-approval' } })
    })
    expect(screen.queryByRole('link', { name: '승인 예산 확인' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '이 실행으로 예산 승인' })).not.toBeInTheDocument()
  })
})
