import { describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { DecisionWorkspaceAnalysis } from '@/app/enterprise/decision-workspace-analysis'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { decisionAnalysisGraphsFixture } from '../../../support/decision-analysis-graphs'
import { decisionWorkspaceScreenFixture } from '../../../support/decision-workspace-screen'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
describe('저장된 분석의 화면 복원·권한 회수', () => {
  it('접수 응답이 실패해도 재시도에는 같은 명령 키와 고정 평가를 사용합니다', async () => {
    const view = await decisionWorkspaceScreenFixture()
    const keys: (string | null)[] = [],
      bodies: Record<string, unknown>[] = []
    const comparison = '10000000-0000-4000-8000-000000000008'
    const status = {
      format: 'ai-cost-dashboard/decision-analysis-status',
      context: view.context,
      startAvailable: { cost_graphs: true, sensitivity: false },
      comparisonEvaluations: [
        {
          id: comparison,
          createdAt: '2026-10-01T00:00:00.000Z',
          period: view.comparisonScope.period,
        },
      ],
      jobs: { cost_graphs: null, sensitivity: null },
    }
    const api = new PlatformApiClient({
      getToken: async () => 'demo',
      fetcher: vi.fn(async (_url, init) => {
        if (init?.method !== 'POST') return json(status)
        keys.push(new Headers(init.headers).get('Idempotency-Key'))
        bodies.push(JSON.parse(String(init.body)))
        return json({ code: 'INTERNAL_ERROR' }, 500)
      }),
    })
    render(<DecisionWorkspaceAnalysis api={api} view={view} canEvaluate onDenied={vi.fn()} />)
    const button = await screen.findByRole('button', { name: '비용 추이·변화 분석' })
    await vi.waitFor(() => expect(button).not.toBeDisabled())
    fireEvent.change(screen.getByRole('combobox'), { target: { value: comparison } })
    fireEvent.click(button)
    await screen.findByRole('alert')
    fireEvent.click(screen.getByRole('button', { name: '분석 다시 조회' }))
    await vi.waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(screen.getByRole('combobox')).toHaveValue(comparison)
    await vi.waitFor(() => expect(button).not.toBeDisabled())
    fireEvent.click(button)
    await vi.waitFor(() => expect(keys).toHaveLength(2))
    expect(keys[0]).toBe(keys[1])
    expect(bodies[0]?.evaluationRunId).toBe(view.context.evaluationRunId)
    expect(bodies[0]?.evaluationFingerprint).toBe(view.basis.fingerprint)
    expect(bodies[1]).toEqual(bodies[0])
    expect(bodies[0]).not.toHaveProperty('amount')
  })
  it('새 화면에서 완료 결과를 읽고 근거 권한이 거부되면 금액과 상세를 지웁니다', async () => {
    const view = await decisionWorkspaceScreenFixture(),
      docs = await decisionAnalysisGraphsFixture()
    const job = {
      jobId: '10000000-0000-4000-8000-000000000009',
      state: 'completed',
      input: { comparisonEvaluationRunId: null },
      result: {
        payloadHash: 'a'.repeat(64),
        output: { analysisKind: 'cost_graphs', document: docs.costGraphs },
      },
    }
    const status = {
      format: 'ai-cost-dashboard/decision-analysis-status',
      context: view.context,
      startAvailable: { cost_graphs: true, sensitivity: false },
      comparisonEvaluations: [],
      jobs: { cost_graphs: job, sensitivity: null },
    }
    const denied = vi.fn()
    const api = new PlatformApiClient({
      getToken: async () => 'demo',
      fetcher: vi.fn(async (url) =>
        String(url).includes('/decision-cases/') ? json(status) : json({ code: 'FORBIDDEN' }, 403),
      ),
    })
    render(<DecisionWorkspaceAnalysis api={api} view={view} canEvaluate onDenied={denied} />)
    expect(await screen.findByText('9,007,199,254,740,993.125 KRW')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '관측 청구 비용 근거' }))
    await screen.findByRole('alert')
    expect(denied).toHaveBeenCalledOnce()
    expect(screen.queryByText('9,007,199,254,740,993.125 KRW')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('안건 변경 후 늦게 끝난 이전 조회의 금액을 표시하지 않습니다', async () => {
    const view = await decisionWorkspaceScreenFixture()
    let complete: (v: Response) => void = () => {}
    const api = new PlatformApiClient({
      getToken: async () => 'demo',
      fetcher: vi.fn(
        () =>
          new Promise<Response>((r) => {
            complete = r
          }),
      ),
    })
    const rendered = render(
      <DecisionWorkspaceAnalysis api={api} view={view} canEvaluate onDenied={vi.fn()} />,
    )
    rendered.unmount()
    complete(json({ format: 'stale' }))
    expect(screen.queryByText('비용 추이')).toBeNull()
  })
})
