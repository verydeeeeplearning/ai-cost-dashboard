import { describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { DecisionWorkspaceAnalysis } from '@/app/enterprise/decision-workspace-analysis'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { decisionAnalysisGraphsFixture } from '../../../support/decision-analysis-graphs'
import { decisionWorkspaceScreenFixture } from '../../../support/decision-workspace-screen'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
describe('저장된 분석의 화면 복원·권한 회수', () => {
  it.each(['fx_rate', 'assumption_scenarios'] as const)(
    '새 %s 분석에는 서버 범위와 별도 정책 pin을 전달합니다',
    async (axis) => {
      const view = await decisionWorkspaceScreenFixture(),
        bodies: Record<string, unknown>[] = []
      const pin = {
        evidenceRevisionId: '00000000-0000-4000-8000-000000000880',
        payloadHash: 'b'.repeat(64),
        modelSourceManifestHash: 'a'.repeat(64),
      }
      const parameters = {
        axis: 'monthly_demand',
        values: ['50000', '100000', '200000'],
        searchResolution: '1',
      }
      const status = {
        format: 'ai-cost-dashboard/decision-analysis-status',
        context: view.context,
        startAvailable: { cost_graphs: true, sensitivity: true },
        comparisonEvaluations: [],
        jobs: { cost_graphs: null, sensitivity: null },
        sensitivityModel: { parameters, publicSources: [] },
      }
      const fixed = {
        format: 'ai-cost-dashboard/decision-sensitivity-axes',
        context: {
          ...view.context,
          evaluationFingerprint: view.basis.fingerprint,
          modelSourceManifestHash: pin.modelSourceManifestHash,
        },
        syntheticDependency: true,
        fixedPolicy: { ...pin },
        axes: [
          {
            axis,
            label: '비교 가정',
            unit: '단위',
            reason: '회사가 명시한 범위입니다.',
            low: '1200',
            base: '1300',
            high: '1400',
            validDomain: { min: '1000', max: '1600' },
            allowed: true,
            reasonCode: null,
          },
        ],
        scenarios: [
          {
            id: 'allowed-low',
            label: '낮음',
            demand: '100000',
            wageMultiplier: '0.8',
            usdFxRate: '1200',
            gpuUtilization: null,
          },
          {
            id: 'allowed-high',
            label: '높음',
            demand: '120000',
            wageMultiplier: '1.2',
            usdFxRate: '1400',
            gpuUtilization: null,
          },
        ],
        actions: { prepare: { allowed: false }, enqueue: { allowed: true } },
      }
      const api = new PlatformApiClient({
        getToken: async () => 'synthetic-test-token',
        fetcher: vi.fn(async (url, init) => {
          if (init?.method === 'POST') {
            bodies.push(JSON.parse(String(init.body)))
            return json({ code: 'INTERNAL_ERROR' }, 500)
          }
          return json(String(url).includes('/sensitivity-axes?') ? fixed : status)
        }),
      })
      render(<DecisionWorkspaceAnalysis api={api} view={view} canEvaluate onDenied={vi.fn()} />)
      fireEvent.click(await screen.findByRole('button', { name: '변화 가정 확인' }))
      const run = await screen.findByRole('button', { name: '선택한 변화 영향 분석' })
      fireEvent.click(run)
      await screen.findByRole('alert')
      expect(bodies[0]).toMatchObject({
        analysisKind: 'sensitivity',
        axisPolicyPin: pin,
        parameters:
          axis === 'fx_rate'
            ? { axis, values: ['1200', '1300', '1400'], searchResolution: '1' }
            : {
                axis,
                values: [],
                searchResolution: null,
                scenarioIds: ['allowed-low', 'allowed-high'],
              },
      })
      expect(bodies[0]).not.toHaveProperty('amount')
    },
  )
  it('고정 모델의 수요 범위로 분석을 접수하고 공개 출처를 표시합니다', async () => {
    const view = await decisionWorkspaceScreenFixture()
    const parameters = {
      axis: 'monthly_demand',
      values: ['50000', '100000', '200000'],
      searchResolution: '1',
    }
    const bodies: Record<string, unknown>[] = []
    const status = {
      format: 'ai-cost-dashboard/decision-analysis-status',
      context: view.context,
      startAvailable: { cost_graphs: true, sensitivity: true },
      comparisonEvaluations: [],
      jobs: { cost_graphs: null, sensitivity: null },
      sensitivityModel: {
        parameters,
        publicSources: [
          {
            revisionId: 'public-1',
            publisher: 'Google',
            attribution: 'Google Gemini API pricing, CC BY 4.0',
            sourceLocation: 'https://ai.google.dev/gemini-api/docs/pricing',
            licenseLocation: 'https://creativecommons.org/licenses/by/4.0/',
            licenseName: 'CC BY 4.0',
            observedAt: '2026-10-10T19:32:48.000Z',
          },
        ],
      },
    }
    const api = new PlatformApiClient({
      getToken: async () => 'demo',
      fetcher: vi.fn(async (_url, init) => {
        if (init?.method !== 'POST') return json(status)
        bodies.push(JSON.parse(String(init.body)))
        return json({ code: 'INTERNAL_ERROR' }, 500)
      }),
    })
    render(<DecisionWorkspaceAnalysis api={api} view={view} canEvaluate onDenied={vi.fn()} />)
    const button = await screen.findByRole('button', { name: '수요 전환 조건 분석' })
    await vi.waitFor(() => expect(button).not.toBeDisabled())
    expect(screen.getByRole('link', { name: 'Google' })).toHaveAttribute(
      'href',
      'https://ai.google.dev/gemini-api/docs/pricing',
    )
    fireEvent.click(button)
    await screen.findByRole('alert')
    expect(bodies[0]).toMatchObject({
      analysisKind: 'sensitivity',
      parameters,
      evaluationRunId: view.context.evaluationRunId,
    })
    expect(bodies[0]).not.toHaveProperty('comparisonEvaluationRunId')
    expect(bodies[0]).not.toHaveProperty('amount')
  })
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
  it('두 종류의 저장 결과를 함께 복원하고 근거를 열 때 둘 다 현재 권한을 확인합니다', async () => {
    const view = await decisionWorkspaceScreenFixture(),
      docs = await decisionAnalysisGraphsFixture()
    const cost = {
      jobId: '10000000-0000-4000-8000-000000000009',
      state: 'completed',
      input: { comparisonEvaluationRunId: null },
      result: {
        payloadHash: 'a'.repeat(64),
        output: { analysisKind: 'cost_graphs', document: docs.costGraphs },
      },
    }
    const sensitivity = {
      jobId: '10000000-0000-4000-8000-000000000010',
      state: 'completed',
      input: { comparisonEvaluationRunId: null },
      result: {
        payloadHash: 'b'.repeat(64),
        output: { analysisKind: 'sensitivity', document: docs.sensitivity },
      },
    }
    const status = {
      format: 'ai-cost-dashboard/decision-analysis-status',
      context: view.context,
      startAvailable: { cost_graphs: false, sensitivity: false },
      sensitivityModel: null,
      comparisonEvaluations: [],
      jobs: { cost_graphs: cost, sensitivity },
    }
    const reads: string[] = []
    const api = new PlatformApiClient({
      getToken: async () => 'demo',
      fetcher: vi.fn(async (url) => {
        if (String(url).includes('/decision-cases/')) return json(status)
        reads.push(String(url))
        return json(String(url).includes(cost.jobId) ? cost : sensitivity)
      }),
    })
    render(
      <DecisionWorkspaceAnalysis api={api} view={view} canEvaluate={false} onDenied={vi.fn()} />,
    )
    expect(await screen.findByText('9,007,199,254,740,993.125 KRW')).toBeTruthy()
    expect(await screen.findByRole('heading', { name: '수요별 전환 조건' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '관측 청구 비용 근거' }))
    await screen.findByRole('dialog')
    expect(reads).toHaveLength(2)
    expect(reads[0]).toContain(cost.jobId)
    expect(reads[1]).toContain(sensitivity.jobId)
  })
})
