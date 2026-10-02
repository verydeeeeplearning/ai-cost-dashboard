import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ActualsPageClient } from '@/app/projects/[projectId]/actuals/actuals-page-client'
import { platformBudgetViews } from '../../../support/platform-budget-views'
import { actualsSummary, periodMapping } from '../../../support/actuals'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'

const hooks = vi.hoisted(() => {
  const request = vi.fn()
  return {
    request,
    api: { request, download: vi.fn() },
    ownerId: 'owner',
    organizationId: '',
    permissions: ['project.read', 'scenario.write'],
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
vi.mock('@/app/projects/[projectId]/project-detail-client', () => ({
  ProjectDetailClient: () => <p>프로젝트의 모델·가격 변경 검토</p>,
}))
beforeEach(() => {
  hooks.request.mockReset()
  hooks.ownerId = 'owner'
  hooks.permissions = ['project.read', 'scenario.write']
})
async function fixture() {
  const f = await platformBudgetViews()
  hooks.organizationId = f.project.organizationId
  hooks.request.mockImplementation(async (path: string) => {
    if (path.endsWith('/budget-baselines')) return f.baselines
    if (path.includes('/actual-periods'))
      return { items: [periodMapping({ baselineId: f.approved.baseline.id })] }
    if (path.includes('/actuals?')) return actualsSummary({ baselineId: f.approved.baseline.id })
    return f.project
  })
  return { ...f, user: userEvent.setup() }
}

describe('실적과 모델 변경의 권한·선택 분리', () => {
  it('실적 조회 실패 뒤에도 모델 변경을 열고 청구 자료를 다시 요청하지 않는다', async () => {
    const f = await fixture()
    hooks.permissions = ['project.read', 'billing.read']
    hooks.request.mockImplementation(async (path: string) => {
      if (path.endsWith('/budget-baselines'))
        throw new PlatformApiError(503, {
          code: 'STORAGE_UNAVAILABLE',
          message: '실적 자료를 읽지 못했다.',
        })
      return f.project
    })
    render(<ActualsPageClient projectId={f.project.id} />)
    await screen.findByRole('alert')
    const calls = hooks.request.mock.calls.length
    await f.user.click(screen.getByRole('tab', { name: '모델·가격·조건 변경' }))
    expect(screen.getByText('프로젝트의 모델·가격 변경 검토')).toBeInTheDocument()
    expect(hooks.request.mock.calls).toHaveLength(calls)
  })

  it('같은 계정의 실적 권한을 회수하면 이전 금액을 숨기고 비용 자료를 추가로 요청하지 않는다', async () => {
    const f = await fixture()
    hooks.permissions = ['project.read', 'billing.read']
    const rendered = render(<ActualsPageClient projectId={f.project.id} />)
    await screen.findByRole('region', { name: '실적 요약' })
    const calls = hooks.request.mock.calls.filter(([path]) =>
      /budget-baselines|actual-periods|actuals\?/.test(path),
    ).length
    hooks.permissions = ['project.read', 'scenario.write']
    rendered.rerender(<ActualsPageClient projectId={f.project.id} />)
    await screen.findByText(/실적을 보려면 예산 승인자/)
    expect(screen.queryByRole('region', { name: '실적 요약' })).not.toBeInTheDocument()
    await waitFor(() =>
      expect(
        hooks.request.mock.calls.filter(([path]) =>
          /budget-baselines|actual-periods|actuals\?/.test(path),
        ),
      ).toHaveLength(calls),
    )
  })
  it('실적 권한 없는 편집자는 실적·예산 자료를 요청하지 않고 모델 변경을 검토한다', async () => {
    const f = await fixture()
    render(<ActualsPageClient projectId={f.project.id} />)
    await screen.findByText(/실적을 보려면 예산 승인자/)
    expect(
      hooks.request.mock.calls.every(
        ([path]) => !/budget-baselines|actual-periods|actuals\?/.test(path),
      ),
    ).toBe(true)
    await f.user.click(screen.getByRole('tab', { name: '모델·가격·조건 변경' }))
    expect(screen.getByText('프로젝트의 모델·가격 변경 검토')).toBeInTheDocument()
  })

  it('전달한 예산 ID는 첫 승인 대신 지정한 이력으로 조회한다', async () => {
    const f = await fixture()
    hooks.permissions = ['project.read', 'billing.read']
    hooks.request.mockImplementation(async (path: string) => {
      if (path.endsWith('/budget-baselines'))
        return {
          current: { ...f.approved.baseline, id: 'new-current' },
          history: [f.approved.baseline],
        }
      if (path.includes('/actual-periods'))
        return { items: [periodMapping({ baselineId: f.approved.baseline.id })] }
      if (path.includes('/actuals?')) return actualsSummary({ baselineId: f.approved.baseline.id })
      return f.project
    })
    render(
      <ActualsPageClient projectId={f.project.id} initialBaselineId={f.approved.baseline.id} />,
    )
    await screen.findByRole('region', { name: '실적 요약' })
    expect(hooks.request).toHaveBeenCalledWith(
      `/api/projects/${f.project.id}/actual-periods?baselineId=${f.approved.baseline.id}`,
    )
    expect(
      hooks.request.mock.calls.every(([path]) => !path.includes('baselineId=new-current')),
    ).toBe(true)
  })

  it('철회한 예산도 이력의 실적을 읽되 기간 대응을 새로 만들지 않는다', async () => {
    const f = await fixture()
    hooks.permissions = ['project.read', 'billing.read', 'budget.approve']
    hooks.request.mockImplementation(async (path: string) => {
      if (path.endsWith('/budget-baselines'))
        return { current: null, history: [{ ...f.approved.baseline, status: 'withdrawn' }] }
      if (path.includes('/actual-periods'))
        return { items: [periodMapping({ baselineId: f.approved.baseline.id })] }
      if (path.includes('/actuals?')) return actualsSummary({ baselineId: f.approved.baseline.id })
      return f.project
    })
    render(
      <ActualsPageClient projectId={f.project.id} initialBaselineId={f.approved.baseline.id} />,
    )
    await screen.findByRole('region', { name: '실적 요약' })
    expect(screen.queryByRole('button', { name: '새 기간 날짜 지정' })).not.toBeInTheDocument()
    expect(screen.getByText(/철회한 예산은 읽기 전용/)).toBeInTheDocument()
    expect(hooks.request.mock.calls.every(([, options]) => options?.method !== 'POST')).toBe(true)
  })
})
