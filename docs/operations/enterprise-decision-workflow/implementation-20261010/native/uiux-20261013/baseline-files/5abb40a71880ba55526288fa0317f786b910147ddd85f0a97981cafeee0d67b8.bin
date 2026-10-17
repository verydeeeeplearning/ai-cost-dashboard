import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DecisionSupplyChainWorkspace } from '@/app/enterprise/decision-supply-chain-workspace'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { createSupplyChainComparison } from '@/application/enterprise/supply-chain-comparison'
import { createSupplyChainDraftInput } from '@/application/enterprise/supply-chain-draft'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'
import type { StoredSupplyChainEvaluation } from '@/application/enterprise/dtos/supply-chain-evaluation'
import { decisionWorkspaceScreenFixture } from '../../../support/decision-workspace-screen'
import { caseRevision, makeAlternative, uid } from '../../domain/enterprise/decision-fixtures'

vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a {...props}>{children}</a>
  ),
}))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }))
const json = (body: unknown, status = 200) => Response.json(body, { status })
async function fixture() {
  const hasher = new NodeSha256Hasher(),
    caseView = (await decisionWorkspaceScreenFixture()).decisionCase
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
  const document = await createSupplyChainComparison(hasher, input),
    fixed = await createSupplyChainDraftInput(hasher, input, {
      engineArtifactHash: 'd'.repeat(64),
      scenarioIds: [],
      scenarioSelection: 'explicit',
    })
  const job: DecisionAnalysisJobView = {
    organizationId: caseRevision.organizationId,
    dataMode: 'demo',
    jobId: uid(800),
    state: 'completed',
    inputHash: 'e'.repeat(64),
    input: fixed,
    attempt: 1,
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
      createdAt: '2026-10-13T00:00:00Z',
      createdBy: uid(101),
    },
  }
  const frozen: StoredSupplyChainEvaluation = {
    organizationId: caseRevision.organizationId,
    dataMode: 'demo',
    id: uid(802),
    caseRevisionId: caseRevision.id,
    createdAt: '2026-10-13T00:00:00Z',
    createdBy: uid(101),
    document: {
      format: 'ai-cost-dashboard/token-supply-chain-evaluation',
      version: 1,
      engineVersion: 'token-supply-chain/1',
      engineArtifactHash: fixed.engineArtifactHash,
      inputManifest: {
        input: fixed,
        receipt: {
          jobId: job.jobId,
          resultId: uid(801),
          resultPayloadHash: 'c'.repeat(64),
          inputHash: job.inputHash,
          resultHash: 'f'.repeat(64),
          projectionHash: document.projectionHash,
          sourceManifestHash: document.sourceManifestHash,
          engineArtifactHash: fixed.engineArtifactHash,
        },
      },
      inputManifestHash: 'e'.repeat(64),
      resultHash: 'f'.repeat(64),
      fingerprint: 'a'.repeat(64),
      reviewOnly: true,
      result: document,
    },
  }
  let current = caseView
  const fetcher = vi.fn<typeof fetch>(async (url, init) =>
    String(url).includes('/supply-chain-analyses')
      ? json(job, 202)
      : String(url).endsWith('/evaluations/workflow/supply-chain')
        ? json(frozen, 201)
        : String(url).includes('/views/')
          ? json(frozen)
          : init?.method === 'POST'
            ? json(job)
            : json(current),
  )
  const api = new PlatformApiClient({ getToken: async () => 'fixture', fetcher }),
    onFrozen = vi.fn()
  const props = {
    api,
    scope: { organizationId: caseRevision.organizationId, dataMode: 'demo' as const },
    caseId: caseRevision.entityId,
    identityKey: 'session1',
    canEvaluate: true,
    onFrozen,
  }
  return {
    props,
    fetcher,
    job,
    frozen,
    caseView,
    onFrozen,
    setCurrent: (value: typeof current) => {
      current = value
    },
  }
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
describe('공급망 비교·고정의 실제 화면 흐름', () => {
  it('현재 안건을 읽은 뒤 사용자가 분석·고정을 각각 실행합니다', async () => {
    const f = await fixture()
    render(<DecisionSupplyChainWorkspace {...f.props} />)
    await screen.findByRole('button', { name: '현재 자료로 공급망 비교' })
    expect(f.fetcher.mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '현재 자료로 공급망 비교' }))
    await screen.findByRole('table', { name: '같은 업무의 공급망 대안 비교' })
    expect(f.onFrozen).not.toHaveBeenCalled()
    expect(
      f.fetcher.mock.calls.filter(([url]) =>
        String(url).endsWith('/evaluations/workflow/supply-chain'),
      ),
    ).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: '검토안 고정' }))
    await waitFor(() => expect(f.onFrozen).toHaveBeenCalledWith(f.frozen))
    const sent = f.fetcher.mock.calls.find(([url]) =>
      String(url).endsWith('/evaluations/workflow/supply-chain'),
    )![1]!
    expect(JSON.parse(sent.body as string)).toMatchObject({
      contractVersion: 'token-supply-chain/1',
      completedJobId: f.job.jobId,
      expectedInputHash: f.job.inputHash,
      expectedProjectionHash: f.frozen.document.result.projectionHash,
    })
    expect(screen.getByRole('button', { name: '검토안 고정' })).toBeDisabled()
  })
  it('다른 조직의 완료 응답은 표·고정·선택으로 전달하지 않습니다', async () => {
    const f = await fixture()
    f.fetcher.mockImplementation(async (url) =>
      json(
        String(url).includes('/supply-chain-analyses')
          ? { ...f.job, organizationId: uid(999) }
          : f.caseView,
      ),
    )
    render(<DecisionSupplyChainWorkspace {...f.props} />)
    fireEvent.click(await screen.findByRole('button', { name: '현재 자료로 공급망 비교' }))
    await screen.findByRole('alert')
    expect(
      screen.queryByRole('table', { name: '같은 업무의 공급망 대안 비교' }),
    ).not.toBeInTheDocument()
    expect(f.onFrozen).not.toHaveBeenCalled()
  })
  it('같은 세션의 불확실한 재시도는 처음 요청의 키·개정·본문을 유지합니다', async () => {
    const f = await fixture(),
      base = f.fetcher.getMockImplementation()!,
      first = { failed: false }
    f.fetcher.mockImplementation(async (url, init) => {
      if (String(url).includes('/supply-chain-analyses') && !first.failed) {
        first.failed = true
        throw new TypeError('network')
      }
      return base(url, init)
    })
    render(<DecisionSupplyChainWorkspace {...f.props} />)
    fireEvent.click(await screen.findByRole('button', { name: '현재 자료로 공급망 비교' }))
    await screen.findByRole('alert')
    fireEvent.click(screen.getByRole('button', { name: '현재 자료로 공급망 비교' }))
    await screen.findByRole('table', { name: '같은 업무의 공급망 대안 비교' })
    const sent = f.fetcher.mock.calls
      .filter(([url]) => String(url).includes('/supply-chain-analyses'))
      .map(([, init]) => init!)
    expect(sent).toHaveLength(2)
    const [firstSent, secondSent] = sent
    if (!firstSent || !secondSent) throw new Error('두 재시도 요청이 필요합니다.')
    expect(firstSent.body).toBe(secondSent.body)
    expect(firstSent.headers).toEqual(secondSent.headers)
  })
  it('고정 문서는 명시 새 버전으로 열며 현재 head 변경은 이력 자체를 덮어쓰지 않습니다', async () => {
    const f = await fixture()
    f.setCurrent({
      ...f.caseView,
      revision: { ...f.caseView.revision, id: uid(900) },
      decisionCase: { ...f.caseView.decisionCase, currentRevisionId: uid(900), generation: 2 },
    })
    render(
      <DecisionSupplyChainWorkspace
        {...f.props}
        frozenEvaluationId={f.frozen.id}
        expectedFingerprint={f.frozen.document.fingerprint}
      />,
    )
    await screen.findByRole('table', { name: '같은 업무의 공급망 대안 비교' })
    expect(screen.getByText(/현재 안건 개정이 바뀌었습니다/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '검토안 고정' })).toBeDisabled()
    expect(
      f.fetcher.mock.calls.some(([url]) =>
        String(url).includes('contractVersion=token-supply-chain%2F1'),
      ),
    ).toBe(true)
    expect(f.onFrozen).not.toHaveBeenCalled()
  })
  it('권한·세션이 바뀌면 이전 표와 늦게 도착한 응답을 버립니다', async () => {
    const f = await fixture()
    const rendered = render(
      <DecisionSupplyChainWorkspace {...f.props} frozenEvaluationId={f.frozen.id} />,
    )
    await screen.findByRole('table', { name: '같은 업무의 공급망 대안 비교' })
    f.fetcher.mockImplementation(async () =>
      json({ code: 'FORBIDDEN', message: '권리가 철회되었습니다.' }, 403),
    )
    rendered.rerender(
      <DecisionSupplyChainWorkspace
        {...f.props}
        identityKey="session2"
        canEvaluate={false}
        frozenEvaluationId={f.frozen.id}
      />,
    )
    await screen.findByRole('alert')
    expect(
      screen.queryByRole('table', { name: '같은 업무의 공급망 대안 비교' }),
    ).not.toBeInTheDocument()
    expect(f.onFrozen).not.toHaveBeenCalled()
  })
  it('과거 고정 문서에서 다시 분석한 새 고정 응답에 과거 fingerprint를 요구하지 않습니다', async () => {
    const f = await fixture(),
      original = f.fetcher.getMockImplementation()!
    if (f.job.result?.version !== 2) throw new Error('새 결과 fixture가 필요합니다.')
    const nextResult = {
      ...f.job.result,
      jobId: uid(803),
      id: uid(804),
      payloadHash: '9'.repeat(64),
    }
    const nextJob: DecisionAnalysisJobView = {
      ...f.job,
      jobId: nextResult.jobId,
      result: nextResult,
    }
    const nextFrozen: StoredSupplyChainEvaluation = {
      ...f.frozen,
      id: uid(805),
      document: {
        ...f.frozen.document,
        fingerprint: 'b'.repeat(64),
        inputManifest: {
          ...f.frozen.document.inputManifest,
          receipt: {
            ...f.frozen.document.inputManifest.receipt,
            jobId: nextResult.jobId,
            resultId: nextResult.id,
            resultPayloadHash: nextResult.payloadHash,
          },
        },
      },
    }
    f.fetcher.mockImplementation(async (url, init) =>
      String(url).includes('/supply-chain-analyses')
        ? json(nextJob, 202)
        : String(url).endsWith('/evaluations/workflow/supply-chain')
          ? json(nextFrozen, 201)
          : original(url, init),
    )
    render(
      <DecisionSupplyChainWorkspace
        {...f.props}
        frozenEvaluationId={f.frozen.id}
        expectedFingerprint={f.frozen.document.fingerprint}
      />,
    )
    await screen.findByRole('table', { name: '같은 업무의 공급망 대안 비교' })
    fireEvent.click(screen.getByRole('button', { name: '현재 자료로 공급망 비교' }))
    await waitFor(() => expect(screen.getByRole('button', { name: '검토안 고정' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: '검토안 고정' }))
    await waitFor(() => expect(f.onFrozen).toHaveBeenCalledWith(nextFrozen))
  })

  it('timeout 뒤 queued 재시도는 같은 작업을 서버에 다시 실행하고 새 접수를 만들지 않습니다', async () => {
    const f = await fixture(),
      original = f.fetcher.getMockImplementation()!
    const queued: DecisionAnalysisJobView = {
      ...f.job,
      state: 'queued',
      errorCode: 'ANALYSIS_EXECUTION_TIMEOUT',
      availableAt: '2026-10-13T00:00:01Z',
      result: null,
    }
    let runs = 0
    f.fetcher.mockImplementation(async (url, init) => {
      const path = String(url)
      if (path.includes('/supply-chain-analyses')) return json(queued, 202)
      if (path.endsWith('/run')) return json(++runs === 1 ? queued : f.job)
      if (path.includes('/analysis-jobs/')) return json(queued)
      return original(url, init)
    })
    render(<DecisionSupplyChainWorkspace {...f.props} />)
    const button = await screen.findByRole('button', { name: '현재 자료로 공급망 비교' })
    vi.useFakeTimers()
    fireEvent.click(button)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(runs).toBe(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000)
    })
    expect(runs).toBe(2)
    expect(screen.getByRole('table', { name: '같은 업무의 공급망 대안 비교' })).toBeInTheDocument()
    expect(
      f.fetcher.mock.calls.filter(([url]) => String(url).includes('/supply-chain-analyses')),
    ).toHaveLength(1)
    expect(f.onFrozen).not.toHaveBeenCalled()
  })

  it('queued 조회 중 세션이 바뀌면 늦은 응답으로 실행·표·고정을 만들지 않습니다', async () => {
    const f = await fixture(),
      original = f.fetcher.getMockImplementation()!
    const queued: DecisionAnalysisJobView = { ...f.job, state: 'queued', result: null }
    let release!: (response: Response) => void,
      reads = 0,
      runs = 0
    const gate = new Promise<Response>((resolve) => {
      release = resolve
    })
    f.fetcher.mockImplementation(async (url, init) => {
      const path = String(url)
      if (path.includes('/supply-chain-analyses')) return json(queued, 202)
      if (path.endsWith('/run')) {
        runs++
        return json(queued)
      }
      if (path.includes('/analysis-jobs/')) {
        reads++
        return gate
      }
      return original(url, init)
    })
    const rendered = render(<DecisionSupplyChainWorkspace {...f.props} />)
    const button = await screen.findByRole('button', { name: '현재 자료로 공급망 비교' })
    vi.useFakeTimers()
    fireEvent.click(button)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000)
    })
    expect(reads).toBe(1)
    rendered.rerender(
      <DecisionSupplyChainWorkspace {...f.props} identityKey="next-session" canEvaluate={false} />,
    )
    await act(async () => {
      release(json(queued))
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(runs).toBe(1)
    expect(
      screen.queryByRole('table', { name: '같은 업무의 공급망 대안 비교' }),
    ).not.toBeInTheDocument()
    expect(f.onFrozen).not.toHaveBeenCalled()
  })

  it('viewer는 timeout 재시도를 포함한 실행 요청을 보내지 않습니다', async () => {
    const f = await fixture()
    render(<DecisionSupplyChainWorkspace {...f.props} canEvaluate={false} />)
    const button = await screen.findByRole('button', { name: '현재 자료로 공급망 비교' })
    expect(button).toBeDisabled()
    fireEvent.click(button)
    expect(f.fetcher.mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true)
  })

  it.each(['enqueue', 'run'] as const)(
    '%s의503·자료 한도 오류는 이전 완료 표를 유지하고 가짜0으로 바꾸지 않습니다',
    async (stage) => {
      const f = await fixture(),
        original = f.fetcher.getMockImplementation()!
      render(<DecisionSupplyChainWorkspace {...f.props} />)
      fireEvent.click(await screen.findByRole('button', { name: '현재 자료로 공급망 비교' }))
      const table = await screen.findByRole('table', { name: '같은 업무의 공급망 대안 비교' })
      const originalText = table.textContent
      const queued: DecisionAnalysisJobView = { ...f.job, state: 'queued', result: null }
      const quota = () =>
        Response.json(
          {
            code: 'QUOTA_EXCEEDED',
            message: '자료 한도에 도달했습니다. 5초 뒤 다시 확인하세요.',
            retryable: true,
          },
          { status: 503, headers: { 'Retry-After': '5' } },
        )
      f.fetcher.mockImplementation(async (url, init) => {
        const path = String(url)
        if (path.includes('/supply-chain-analyses'))
          return stage === 'enqueue' ? quota() : json(queued, 202)
        if (path.endsWith('/run')) return quota()
        return original(url, init)
      })
      fireEvent.click(screen.getByRole('button', { name: '현재 자료로 공급망 비교' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('5초 뒤 다시 확인')
      expect(screen.getByRole('table', { name: '같은 업무의 공급망 대안 비교' }).textContent).toBe(
        originalText,
      )
      expect(screen.getByText(/이전에 검증한 완료 결과입니다/)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: '검토안 고정' })).toBeDisabled()
      expect(
        screen.queryByText('고정 입력으로 공급망 대안을 비교하고 있습니다.'),
      ).not.toBeInTheDocument()
      expect(
        screen.getByRole('button', {
          name: stage === 'enqueue' ? '현재 자료로 공급망 비교' : '분석 상태 다시 확인',
        }),
      ).toBeEnabled()
      expect(f.onFrozen).not.toHaveBeenCalled()
      const requests = f.fetcher.mock.calls.length
      vi.useFakeTimers()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000)
      })
      expect(f.fetcher).toHaveBeenCalledTimes(requests)
    },
  )

  it.each(['source_rights', 'read_again', 'session'] as const)(
    '이전 결과도 %s 변경 이후에는 표시하지 않습니다',
    async (change) => {
      const f = await fixture(),
        original = f.fetcher.getMockImplementation()!
      const rendered = render(<DecisionSupplyChainWorkspace {...f.props} />)
      fireEvent.click(await screen.findByRole('button', { name: '현재 자료로 공급망 비교' }))
      await screen.findByRole('table', { name: '같은 업무의 공급망 대안 비교' })
      const queued: DecisionAnalysisJobView = { ...f.job, state: 'queued', result: null }
      f.fetcher.mockImplementation(async (url, init) => {
        const path = String(url)
        if (path.includes('/supply-chain-analyses')) return json(queued, 202)
        if (path.endsWith('/run'))
          return json({ code: 'QUOTA_EXCEEDED', message: '자료 한도 오류', retryable: true }, 503)
        return original(url, init)
      })
      fireEvent.click(screen.getByRole('button', { name: '현재 자료로 공급망 비교' }))
      await screen.findByText(/이전에 검증한 완료 결과입니다/)
      if (change === 'session') {
        rendered.rerender(
          <DecisionSupplyChainWorkspace
            {...f.props}
            identityKey="new-session"
            canEvaluate={false}
          />,
        )
        await screen.findByRole('button', { name: '현재 자료로 공급망 비교' })
      } else {
        f.fetcher.mockImplementation(async (url, init) => {
          if (String(url).includes('/analysis-jobs/') && !String(url).endsWith('/run'))
            return json(queued)
          if (String(url).endsWith('/run'))
            return json(
              { code: 'EVIDENCE_ACCESS_REVOKED', message: '원천 권리가 회수되었습니다.' },
              422,
            )
          return original(url, init)
        })
        fireEvent.click(
          screen.getByRole('button', {
            name: change === 'source_rights' ? '분석 상태 다시 확인' : '현재 안건 다시 조회',
          }),
        )
        if (change === 'source_rights') await screen.findByText('원천 권리가 회수되었습니다.')
        else await screen.findByRole('button', { name: '현재 자료로 공급망 비교' })
      }
      expect(screen.queryByText(/이전에 검증한 완료 결과입니다/)).not.toBeInTheDocument()
      expect(
        screen.queryByRole('table', { name: '같은 업무의 공급망 대안 비교' }),
      ).not.toBeInTheDocument()
      expect(f.onFrozen).not.toHaveBeenCalled()
    },
  )

  it('첫 실행의429·재시도 안내는 빈 성공 표나0원 결과를 만들지 않고 진행 중 상태를 닫습니다', async () => {
    const f = await fixture(),
      original = f.fetcher.getMockImplementation()!
    const queued: DecisionAnalysisJobView = { ...f.job, state: 'queued', result: null }
    f.fetcher.mockImplementation(async (url, init) => {
      const path = String(url)
      if (path.includes('/supply-chain-analyses')) return json(queued, 202)
      if (path.endsWith('/run'))
        return Response.json(
          {
            code: 'RATE_LIMITED',
            message: '요청이 많습니다. 2초 뒤 다시 확인하세요.',
            retryable: true,
          },
          { status: 429, headers: { 'Retry-After': '2' } },
        )
      return original(url, init)
    })
    render(<DecisionSupplyChainWorkspace {...f.props} />)
    fireEvent.click(await screen.findByRole('button', { name: '현재 자료로 공급망 비교' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('2초 뒤 다시 확인')
    expect(
      screen.queryByRole('table', { name: '같은 업무의 공급망 대안 비교' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '검토안 고정' })).not.toBeInTheDocument()
    expect(
      screen.queryByText('고정 입력으로 공급망 대안을 비교하고 있습니다.'),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '분석 상태 다시 확인' })).toBeEnabled()
    expect(f.onFrozen).not.toHaveBeenCalled()
  })
})
