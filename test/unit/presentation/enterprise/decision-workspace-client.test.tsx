import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DecisionWorkspaceClient } from '@/app/enterprise/decision-workspace-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import type { DecisionWorkspaceDto } from '@/application/enterprise/dtos/decision-workspace'
import { decisionWorkspaceScreenFixture } from '../../../support/decision-workspace-screen'

vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a {...props}>{children}</a>
  ),
}))
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
afterEach(() => vi.restoreAllMocks())

const reviewList = (view: DecisionWorkspaceDto) => ({
  ...view.context,
  evaluationFingerprint: view.basis.fingerprint,
  items: [],
  canCreate: false,
  reviewerOptions: { roles: ['editor', 'admin'], users: [] },
  reviewedMeans: 'review_only',
})
describe('안건 화면의 요청·권한·재시도', () => {
  it('검토 요청 직접 링크는 고정 평가를 유지하고 기록 상세를 펼칩니다', async () => {
    const view = await decisionWorkspaceScreenFixture()
    const previous = window.location.href
    window.history.replaceState(null, '', '#review-requests')
    try {
      const fetcher = vi.fn(async (url: string | URL | Request) =>
        json(
          String(url).includes('/review-requests')
            ? reviewList(view)
            : String(url)
                  .split('?')[0]!
                  .endsWith(`/enterprise/decision-cases/${view.context.caseId}`)
              ? view.decisionCase
              : view,
        ),
      )
      const api = new PlatformApiClient({ getToken: async () => 'synthetic', fetcher })
      render(
        <DecisionWorkspaceClient
          api={api}
          scope={view.context}
          caseId={view.context.caseId}
          evaluationRunId={view.context.evaluationRunId}
          identityKey="direct-review"
          canEvaluate
          onEvaluation={vi.fn()}
        />,
      )
      await screen.findByText('아직 검토 요청이 없습니다.')
      expect(screen.getByText('선택 기록·검토 요청').closest('details')).toHaveAttribute('open')
      expect(screen.getByRole('region', { name: '고정 평가 검토 요청' }).id).toBe('review-requests')
      expect(
        fetcher.mock.calls.some(([url]) => String(url).includes(view.context.evaluationRunId)),
      ).toBe(true)
    } finally {
      window.history.replaceState(null, '', previous)
    }
  })
  it('검토 요청 GET 409에서도 열린 그래프와 근거를 지웁니다', async () => {
    const consoleError = vi.spyOn(console, 'error')
    const view = await decisionWorkspaceScreenFixture()
    let denied = false
    const api = new PlatformApiClient({
      getToken: async () => 'synthetic',
      fetcher: vi.fn(async (url) => {
        if (String(url).includes('/review-requests'))
          return denied
            ? json(
                { code: 'VALIDATION_REQUIRED', message: '현재 원천 사용권을 확인해야 합니다.' },
                409,
              )
            : json(reviewList(view))
        if (String(url).includes('/graphs/'))
          return json({
            format: 'ai-cost-dashboard/decision-graph-detail',
            version: 1,
            context: view.context,
            basis: view.basis,
            comparisonScope: view.comparisonScope,
            syntheticDependency: true,
            graphId: 'G03',
            point: view.table[0],
          })
        return json(
          String(url).split('?')[0]!.endsWith(`/enterprise/decision-cases/${view.context.caseId}`)
            ? view.decisionCase
            : view,
        )
      }),
    })
    render(
      <DecisionWorkspaceClient
        api={api}
        scope={view.context}
        caseId={view.context.caseId}
        evaluationRunId={view.context.evaluationRunId}
        macroSelection={{
          alternativeRevisionId: view.decisionCase.alternatives[0]!.id,
          policyId: '00000000-0000-4000-8000-000000000810',
        }}
        identityKey="session"
        canEvaluate
        onEvaluation={vi.fn()}
      />,
    )
    await screen.findByText('아직 검토 요청이 없습니다.')
    fireEvent.click(screen.getByText('선택 기록·검토 요청'))
    fireEvent.click(screen.getByText('공개 자료·임금·GPU·전력 설정'))
    expect(screen.getByRole('region', { name: '클라우드 GPU 임대 검토' })).toBeTruthy()
    expect(consoleError.mock.calls.some((call) => String(call[0]).includes('same key'))).toBe(false)
    const reviewHref = screen
      .getByRole('link', { name: '이 고정 평가로 결정 검토' })
      .getAttribute('href')!
    expect(reviewHref).toContain(`macroAlternativeId=${view.decisionCase.alternatives[0]!.id}`)
    expect(reviewHref).toContain('macroPolicyId=00000000-0000-4000-8000-000000000810')
    fireEvent.click(await screen.findByRole('button', { name: '현행 상담 지원 비용 근거' }))
    await screen.findByRole('heading', { name: '현행 상담 지원 · 비용 근거' })
    denied = true
    fireEvent.click(screen.getByRole('button', { name: '검토 요청 다시 조회' }))
    await screen.findByRole('heading', { name: '안건을 불러오지 못했습니다' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByText('12,345.678901234567 KRW')).toBeNull()
    expect(screen.queryByRole('region', { name: '고정 평가 검토 요청' })).toBeNull()
  })
  it('그래프와 상세 사이에 품질 정책이 바뀌면 다른 기준의 상세를 열지 않는다', async () => {
    const view = await decisionWorkspaceScreenFixture()
    const point = view.table[0]!
    const detail = {
      format: 'ai-cost-dashboard/decision-graph-detail',
      version: 1,
      context: view.context,
      basis: view.basis,
      comparisonScope: view.comparisonScope,
      syntheticDependency: true,
      graphId: 'G03',
      point: {
        ...point,
        quality: {
          ...point.quality,
          sourceBasis: {
            bindingRevisionId: point.pointId,
            bindingHash: 'a'.repeat(64),
            stateRevisionId: point.pointId,
            stateHash: 'b'.repeat(64),
            state: 'withdrawn',
            fingerprint: 'c'.repeat(64),
          },
        },
      },
    }
    const api = new PlatformApiClient({
      getToken: async () => 'synthetic-ui-session',
      fetcher: vi.fn(async (url) =>
        json(
          String(url).includes('/review-requests')
            ? reviewList(view)
            : String(url).includes('/graphs/')
              ? detail
              : String(url)
                    .split('?')[0]!
                    .endsWith(`/enterprise/decision-cases/${view.context.caseId}`)
                ? view.decisionCase
                : view,
        ),
      ),
    })
    render(
      <DecisionWorkspaceClient
        api={api}
        scope={view.context}
        caseId={view.context.caseId}
        evaluationRunId={view.context.evaluationRunId}
        identityKey="session-a"
        canEvaluate
        onEvaluation={vi.fn()}
      />,
    )
    expect(await screen.findByText('아직 검토 요청이 없습니다.')).toBeTruthy()
    fireEvent.click(screen.getByText('선택 기록·검토 요청'))
    expect(screen.getByRole('region', { name: '고정 평가 검토 요청' }).id).toBe('review-requests')
    fireEvent.click(await screen.findByRole('button', { name: '현행 상담 지원 비용 근거' }))
    await screen.findByRole('alert')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByText('12,345.678901234567 KRW')).toBeNull()
  })
  it('상세 조회에서 권한을 잃으면 이전 비용과 열린 근거를 지운다', async () => {
    const view = await decisionWorkspaceScreenFixture()
    const fetcher = vi.fn(async (url: string | URL | Request) =>
      String(url).includes('/review-requests')
        ? json(reviewList(view))
        : String(url).includes('/graphs/')
          ? json({ code: 'FORBIDDEN', message: '현재 조회 권한이 없습니다.' }, 403)
          : json(
              String(url)
                .split('?')[0]!
                .endsWith(`/enterprise/decision-cases/${view.context.caseId}`)
                ? view.decisionCase
                : view,
            ),
    )
    const api = new PlatformApiClient({ getToken: async () => 'synthetic-ui-session', fetcher })
    render(
      <DecisionWorkspaceClient
        api={api}
        scope={view.context}
        caseId={view.context.caseId}
        evaluationRunId={view.context.evaluationRunId}
        identityKey="session-a"
        canEvaluate
        onEvaluation={vi.fn()}
      />,
    )
    const button = await screen.findByRole('button', { name: '현행 상담 지원 비용 근거' })
    expect((screen.getByLabelText('검토 결과') as HTMLSelectElement).disabled).toBe(true)
    expect(screen.queryByRole('button', { name: '검토안 고정' })).toBeNull()
    fireEvent.click(button)
    await screen.findByRole('heading', { name: '안건을 불러오지 못했습니다' })
    expect(screen.queryByText('12,345.678901234567 KRW')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('근거를 불러온 뒤 닫아도 원래 그래프 버튼으로 초점을 돌린다', async () => {
    const view = await decisionWorkspaceScreenFixture()
    const detail = {
      format: 'ai-cost-dashboard/decision-graph-detail',
      version: 1,
      context: view.context,
      basis: view.basis,
      comparisonScope: view.comparisonScope,
      syntheticDependency: true,
      graphId: 'G03',
      point: view.table[0],
    }
    const api = new PlatformApiClient({
      getToken: async () => 'synthetic-ui-session',
      fetcher: vi.fn(async (url) =>
        json(
          String(url).includes('/review-requests')
            ? reviewList(view)
            : String(url).includes('/graphs/')
              ? detail
              : String(url)
                    .split('?')[0]!
                    .endsWith(`/enterprise/decision-cases/${view.context.caseId}`)
                ? view.decisionCase
                : view,
        ),
      ),
    })
    render(
      <DecisionWorkspaceClient
        api={api}
        scope={view.context}
        caseId={view.context.caseId}
        evaluationRunId={view.context.evaluationRunId}
        identityKey="session-a"
        canEvaluate
        onEvaluation={vi.fn()}
      />,
    )
    const button = await screen.findByRole('button', { name: '현행 상담 지원 비용 근거' })
    button.focus()
    fireEvent.click(button)
    await screen.findByRole('heading', { name: '현행 상담 지원 · 비용 근거' })
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(button)
  })
  it('실패한 평가를 재시도할 때 같은 멱등 키를 사용하고 성공한 평가로 이동한다', async () => {
    const view = await decisionWorkspaceScreenFixture(),
      keys: (string | null)[] = []
    const onEvaluation = vi.fn()
    const fetcher = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      if (init?.method !== 'POST') return json(view.decisionCase)
      keys.push(new Headers(init.headers).get('Idempotency-Key'))
      return keys.length === 1
        ? json({ code: 'INTERNAL_ERROR', message: '평가를 저장하지 못했습니다.' }, 500)
        : json({ id: view.context.evaluationRunId }, 201)
    })
    const api = new PlatformApiClient({ getToken: async () => 'synthetic-ui-session', fetcher })
    render(
      <DecisionWorkspaceClient
        api={api}
        scope={view.context}
        caseId={view.context.caseId}
        evaluationRunId={null}
        identityKey="session-a"
        canEvaluate
        onEvaluation={onEvaluation}
      />,
    )
    const button = await screen.findByRole('button', { name: '자동 자료로 기준안 평가' })
    fireEvent.click(button)
    await screen.findByRole('alert')
    fireEvent.click(button)
    await waitFor(() => expect(onEvaluation).toHaveBeenCalledWith(view.context.evaluationRunId))
    expect(keys).toHaveLength(2)
    expect(keys[0]).toBeTruthy()
    expect(keys[1]).toBe(keys[0])
  })
  it('세션 전환 전에 시작한 응답은 다음 세션의 화면에 표시하지 않는다', async () => {
    const view = await decisionWorkspaceScreenFixture()
    let resolveOld: (response: Response) => void = () => {
      throw new Error('이전 요청 없음')
    }
    let calls = 0
    const api = new PlatformApiClient({
      getToken: async () => 'synthetic-ui-session',
      fetcher: vi.fn(async () =>
        ++calls === 1
          ? new Promise<Response>((resolve) => {
              resolveOld = resolve
            })
          : json({ code: 'FORBIDDEN', message: '현재 조회 권한이 없습니다.' }, 403),
      ),
    })
    const props = {
      api,
      scope: view.context,
      caseId: view.context.caseId,
      evaluationRunId: view.context.evaluationRunId,
      canEvaluate: true,
      onEvaluation: vi.fn(),
    }
    const rendered = render(<DecisionWorkspaceClient {...props} identityKey="session-a" />)
    await waitFor(() => expect(calls).toBe(1))
    rendered.rerender(<DecisionWorkspaceClient {...props} identityKey="session-b" />)
    await screen.findByRole('alert')
    resolveOld(json(view))
    await waitFor(() => expect(screen.queryByText('12,345.678901234567 KRW')).toBeNull())
  })
})
