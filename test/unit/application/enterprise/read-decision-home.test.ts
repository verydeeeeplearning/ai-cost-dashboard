import { describe, expect, it, vi } from 'vitest'
import { ReadDecisionHome } from '@/application/enterprise/use-cases/read-decision-home'
import { PlatformError } from '@/application/platform/platform-errors'
import type { ObservationReadPorts } from '@/application/enterprise/ports/observation-unit-of-work'

const scope = { organizationId: '00000000-0000-4000-8000-000000000201', dataMode: 'demo' as const }
const context = {
  actor: { kind: 'anonymous' as const },
  requestId: 'home-test',
  now: new Date('2026-10-11T00:00:00Z'),
}
const period = {
  start: '2026-10-01T00:00:00+09:00',
  end: '2026-11-01T00:00:00+09:00',
  timeZone: 'Asia/Seoul',
}
function fixture() {
  const item = {
    workItemId: 'work',
    sourcesVisibility: 'complete',
    serviceId: 'service',
    targetRevisionId: 'evaluation',
    sources: [],
  }
  const list = { items: [item], fingerprint: 'visible', asOf: context.now.toISOString() }
  const fixed = {
    id: 'evaluation',
    caseRevisionId: 'case-revision',
    document: {
      result: {
        inputManifest: {
          caseInput: { entityId: 'case', targets: [{ type: 'service', serviceId: 'service' }] },
          comparisonScope: { period },
        },
      },
    },
  }
  const graph = { result: { afterBasis: { period } }, fingerprint: 'graph' }
  const job = {
    state: 'completed',
    jobId: 'job',
    input: { caseId: 'case', evaluationRunId: 'evaluation', analysisKind: 'cost_graphs' },
    result: { output: { analysisKind: 'cost_graphs', document: graph } },
  }
  const readEvaluation = vi.fn(async () => fixed)
  const readJob = vi.fn(async () => job)
  const latest = vi.fn(async () => 'job')
  const listInSnapshot = vi.fn(async () => list)
  const requireReadAccess = vi.fn(async () => undefined)
  const tx = {
    currentAccess: { requireReadAccess },
    cases: { getRevision: vi.fn(async () => fixed.document.result.inputManifest.caseInput) },
    evaluations: {
      getWorkflowById: vi.fn(async (_scope: unknown, id: string) => ({ ...fixed, id })),
    },
    analysisJobs: { latest },
  } as unknown as ObservationReadPorts
  const readSnapshot = vi.fn(async <T>(work: (ports: ObservationReadPorts) => Promise<T>) =>
    work(tx),
  )
  const writeSnapshot = vi.fn()
  const deps = {
    unitOfWork: { readSnapshot, writeSnapshot },
    workItems: { listInSnapshot },
    decisions: { readWorkflowEvaluationInSnapshot: readEvaluation },
    jobs: { readInSnapshot: readJob },
  } as unknown as ConstructorParameters<typeof ReadDecisionHome>[0]
  return {
    service: new ReadDecisionHome(deps),
    item,
    list,
    fixed,
    graph,
    job,
    readEvaluation,
    readJob,
    latest,
    listInSnapshot,
    readSnapshot,
    writeSnapshot,
    tx,
  }
}
describe('검토 홈의 저장 근거와 최종 접근', () => {
  it('첫 snapshot은 목록 pin만 읽고 안건·그래프는 최종 새 snapshot에서만 투영합니다', async () => {
    const f = fixture()
    await f.service.execute(context, { scope, filter: 'all', limit: 20 })
    expect(f.listInSnapshot).toHaveBeenCalledTimes(2)
    expect(f.readSnapshot).toHaveBeenCalledTimes(2)
    expect(f.readEvaluation).toHaveBeenCalledTimes(1)
    expect(f.readJob).toHaveBeenCalledTimes(1)
    expect(f.writeSnapshot).not.toHaveBeenCalled()
  })
  it('같은 읽기 snapshot에서 명시 연결 안건과 저장 G01을 반환하고 쓰지 않는다', async () => {
    const f = fixture()
    const home = await f.service.execute(context, { scope, filter: 'all', limit: 20 })
    expect(home.aggregateScope).toBe('authorized_work_items')
    expect(home.caseLinks.work).toMatchObject({
      caseId: 'case',
      evaluationRunId: 'evaluation',
      period,
    })
    expect(home.trend).toMatchObject({ status: 'available', workItemId: 'work', document: f.graph })
    expect(f.readSnapshot).toHaveBeenCalledTimes(2)
    expect(f.readJob).toHaveBeenCalledWith(expect.anything(), scope, 'job', f.tx)
    expect(f.writeSnapshot).not.toHaveBeenCalled()
  })
  it('부분 제한 원천은 안건과 그래프를 추정하지 않는다', async () => {
    const f = fixture()
    f.item.sourcesVisibility = 'partial'
    const home = await f.service.execute(context, { scope, filter: 'all', limit: 20 })
    expect(home.caseLinks).toEqual({})
    expect(home.trend.status).toBe('unavailable')
    expect(f.readEvaluation).not.toHaveBeenCalled()
    expect(f.latest).not.toHaveBeenCalled()
  })
  it('여러 평가를 가리키는 작업은 임의의 최신 안건을 선택하지 않는다', async () => {
    const f = fixture()
    f.item.sources = [{ newEvaluationRunId: 'other' }] as never
    const home = await f.service.execute(context, { scope, filter: 'all', limit: 20 })
    expect(home.caseLinks).toEqual({})
    expect(home.trend.status).toBe('unavailable')
  })
  it('반환 직전 그래프 권리가 철회되면 앞 snapshot의 금액을 남기지 않는다', async () => {
    const f = fixture()
    f.readJob.mockImplementation(async () => {
      if (f.readSnapshot.mock.calls.length >= 2) throw new PlatformError('FORBIDDEN')
      return f.job
    })
    const home = await f.service.execute(context, { scope, filter: 'all', limit: 20 })
    expect(home.trend.status).toBe('unavailable')
    expect(JSON.stringify(home)).not.toContain('"fingerprint":"graph"')
  })
  it('안건 연결이 다른 업무를 가리키면 실패하고 대체 금액을 만들지 않는다', async () => {
    const f = fixture()
    f.fixed.document.result.inputManifest.caseInput.targets[0]!.serviceId = 'other-service'
    await expect(
      f.service.execute(context, { scope, filter: 'all', limit: 20 }),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('반환 직전 목록 권한이나 개정이 바뀌면 혼합된 페이지를 거부한다', async () => {
    const f = fixture()
    f.listInSnapshot
      .mockResolvedValueOnce(f.list)
      .mockResolvedValueOnce({ ...f.list, fingerprint: 'changed' })
    await expect(
      f.service.execute(context, { scope, filter: 'all', limit: 20 }),
    ).rejects.toMatchObject({ code: 'FINGERPRINT_CHANGED' })
  })
})
