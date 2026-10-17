import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DecisionSupplyChainWorkspace } from '@/app/enterprise/decision-supply-chain-workspace'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { createSupplyChainComparison } from '@/application/enterprise/supply-chain-comparison'
import { createSupplyChainDraftInput } from '@/application/enterprise/supply-chain-draft'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'
import { decisionWorkspaceScreenFixture } from '../../../support/decision-workspace-screen'
import { caseRevision, makeAlternative, uid } from '../../domain/enterprise/decision-fixtures'

vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a {...props}>{children}</a>
  ),
}))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }))
const json = (body: unknown, status = 200) => Response.json(body, { status })
const now = '2026-10-13T00:00:30.000Z'
async function fixture() {
  const hasher = new NodeSha256Hasher()
  const caseView = (await decisionWorkspaceScreenFixture()).decisionCase
  const input = {
    contractVersion: 'token-supply-chain/1' as const,
    caseRevision,
    alternatives: [makeAlternative(6), makeAlternative(8)],
    evidence: [],
    publicEvidence: [],
    observationCosts: [],
    registeredResults: [],
    capacity: null,
    contractCash: null,
  }
  const document = await createSupplyChainComparison(hasher, input)
  const fixed = await createSupplyChainDraftInput(hasher, input, {
    engineArtifactHash: 'd'.repeat(64),
    scenarioIds: [],
    scenarioSelection: 'explicit',
  })
  const completed: DecisionAnalysisJobView = {
    organizationId: caseRevision.organizationId,
    dataMode: 'demo',
    jobId: uid(800),
    state: 'completed',
    inputHash: 'e'.repeat(64),
    input: fixed,
    attempt: 2,
    maxAttempts: 3,
    availableAt: '2026-10-13T00:00:00Z',
    leaseUntil: null,
    errorCode: null,
    result: {
      format: 'ai-cost-dashboard/decision-analysis-job-result',
      version: 2,
      organizationId: caseRevision.organizationId,
      dataMode: 'demo',
      id: uid(801),
      jobId: uid(800),
      inputHash: 'e'.repeat(64),
      engineArtifactHash: 'd'.repeat(64),
      analysisKind: 'supply_chain_comparison',
      output: { analysisKind: 'supply_chain_comparison', document },
      resultHash: 'f'.repeat(64),
      payloadHash: 'c'.repeat(64),
      createdAt: now,
      createdBy: uid(101),
    },
  }
  const running: DecisionAnalysisJobView = {
    ...completed,
    state: 'running',
    attempt: 1,
    leaseUntil: '2026-10-13T00:01:00.000Z',
    result: null,
  }
  const expired: DecisionAnalysisJobView = {
    ...running,
    leaseUntil: '2026-10-13T00:00:29.000Z',
  }
  const fetcher = vi.fn<typeof fetch>(async () => json(caseView))
  const onFrozen = vi.fn()
  const props = {
    api: new PlatformApiClient({ getToken: async () => 'fixture', fetcher }),
    scope: { organizationId: caseRevision.organizationId, dataMode: 'demo' as const },
    caseId: caseRevision.entityId,
    identityKey: 'session1',
    canEvaluate: true,
    onFrozen,
  }
  return { caseView, completed, running, expired, fetcher, props, onFrozen }
}
afterEach(async () => {
  await act(async () => {
    cleanup()
  })
  if (vi.isFakeTimers()) {
    vi.clearAllTimers()
    vi.useRealTimers()
  }
})
async function start() {
  const button = await screen.findByRole('button', { name: '현재 자료로 공급망 비교' })
  vi.useFakeTimers()
  vi.setSystemTime(new Date(now))
  fireEvent.click(button)
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0)
  })
}
const runCalls = (fetcher: Awaited<ReturnType<typeof fixture>>['fetcher']) =>
  fetcher.mock.calls.filter(([url]) => String(url).endsWith('/run'))

describe('공급망 running 작업의 만료 lease 복구', () => {
  it('만료 running은 같은 작업의 서버 run을 호출해 완료하고 새 접수를 추가하지 않습니다', async () => {
    const f = await fixture()
    f.fetcher.mockImplementation(async (url) => {
      const path = String(url)
      if (path.includes('/supply-chain-analyses')) return json(f.expired, 202)
      if (path.endsWith('/run')) return json(f.completed)
      if (path.includes('/analysis-jobs/')) return json(f.expired)
      return json(f.caseView)
    })
    render(<DecisionSupplyChainWorkspace {...f.props} />)
    await start()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000)
    })
    expect(runCalls(f.fetcher)).toHaveLength(1)
    expect(String(runCalls(f.fetcher)[0]?.[0])).toContain(f.expired.jobId)
    expect(screen.getByRole('table', { name: '같은 업무의 공급망 대안 비교' })).toBeInTheDocument()
    expect(
      f.fetcher.mock.calls.filter(([url]) => String(url).includes('/supply-chain-analyses')),
    ).toHaveLength(1)
    expect(f.onFrozen).not.toHaveBeenCalled()
  })
  it('유효 running은 GET으로만 확인하고 다른 worker의 실행을 중복 요청하지 않습니다', async () => {
    const f = await fixture()
    f.fetcher.mockImplementation(async (url) => {
      const path = String(url)
      if (path.includes('/supply-chain-analyses')) return json(f.running, 202)
      if (path.includes('/analysis-jobs/')) return json(f.running)
      return json(f.caseView)
    })
    render(<DecisionSupplyChainWorkspace {...f.props} />)
    await start()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000)
    })
    const reads = f.fetcher.mock.calls.filter(([url]) => String(url).includes('/analysis-jobs/'))
    expect(reads).toHaveLength(2)
    expect(reads.every(([, init]) => init?.method === 'GET')).toBe(true)
    expect(runCalls(f.fetcher)).toHaveLength(0)
    expect(
      screen.queryByRole('table', { name: '같은 업무의 공급망 대안 비교' }),
    ).not.toBeInTheDocument()
  })
  it('조회 중 세션이 바뀌면 늦게 도착한 만료 running으로 run을 호출하지 않습니다', async () => {
    const f = await fixture()
    let release!: (response: Response) => void
    const gate = new Promise<Response>((resolve) => {
      release = resolve
    })
    f.fetcher.mockImplementation(async (url) => {
      const path = String(url)
      if (path.includes('/supply-chain-analyses')) return json(f.running, 202)
      if (path.includes('/analysis-jobs/')) return gate
      return json(f.caseView)
    })
    const rendered = render(<DecisionSupplyChainWorkspace {...f.props} />)
    await start()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000)
    })
    rendered.rerender(
      <DecisionSupplyChainWorkspace {...f.props} identityKey="session2" canEvaluate={false} />,
    )
    await act(async () => {
      release(json(f.expired))
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(runCalls(f.fetcher)).toHaveLength(0)
    expect(
      screen.queryByRole('table', { name: '같은 업무의 공급망 대안 비교' }),
    ).not.toBeInTheDocument()
    expect(f.onFrozen).not.toHaveBeenCalled()
  })
  it.each(['rights_revoked', 'cancelled'] as const)(
    '%s 응답 뒤에는 만료 작업을 재실행하지 않습니다',
    async (state) => {
      const f = await fixture()
      f.fetcher.mockImplementation(async (url) => {
        const path = String(url)
        if (path.includes('/supply-chain-analyses')) return json(f.running, 202)
        if (path.includes('/analysis-jobs/'))
          return state === 'rights_revoked'
            ? json({ code: 'EVIDENCE_ACCESS_REVOKED', message: '원천 권리가 회수되었습니다.' }, 422)
            : json({ ...f.expired, state: 'cancelled', leaseUntil: null })
        return json(f.caseView)
      })
      render(<DecisionSupplyChainWorkspace {...f.props} />)
      await start()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000)
      })
      expect(runCalls(f.fetcher)).toHaveLength(0)
      expect(screen.getByRole('alert')).toBeInTheDocument()
      expect(
        screen.queryByText('고정 입력으로 공급망 대안을 비교하고 있습니다.'),
      ).not.toBeInTheDocument()
      expect(
        screen.queryByRole('table', { name: '같은 업무의 공급망 대안 비교' }),
      ).not.toBeInTheDocument()
      expect(f.onFrozen).not.toHaveBeenCalled()
    },
  )
})
