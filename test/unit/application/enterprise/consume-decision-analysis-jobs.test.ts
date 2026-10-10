import { describe, expect, it, vi } from 'vitest'
import { ConsumeDecisionAnalysisJobs } from '@/application/enterprise/use-cases/consume-decision-analysis-jobs'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  EnterpriseReadPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { DecisionAnalysisJobs } from '@/application/enterprise/use-cases/run-decision-analysis-job'

const scope = { organizationId: '00000000-0000-4000-8000-000000000201', dataMode: 'demo' as const }
const requester = '00000000-0000-4000-8000-000000000101'
const context = {
  actor: {
    kind: 'user' as const,
    userId: requester,
    verifiedEmail: null,
    memberships: [],
    platformRoles: [],
  },
  requestId: 'consumer',
  now: new Date('2026-10-11T00:00:00.000Z'),
}
function fixture() {
  const current = vi.fn(async () => context.actor),
    list = vi.fn(async () => ['blocked-job', 'ready-job'])
  const tx = {
    currentAccess: { requireReadAccess: current },
    analysisJobs: { listRunnable: list },
  } as unknown as EnterpriseReadPorts
  const unitOfWork = {
    readSnapshot: async <T>(work: (ports: EnterpriseReadPorts) => Promise<T>) => work(tx),
  } as unknown as EnterpriseUnitOfWork
  const run = vi.fn<DecisionAnalysisJobs['run']>(async (_context, _scope, id) => {
    if (id === 'blocked-job') throw new PlatformError('FORBIDDEN')
    return { state: 'completed' } as Awaited<ReturnType<DecisionAnalysisJobs['run']>>
  })
  const service = new ConsumeDecisionAnalysisJobs({
    unitOfWork,
    jobs: { run },
    clock: { now: () => context.now.toISOString() },
    ids: { next: () => '00000000-0000-4000-8000-000000000601' },
  })
  return { service, current, list, run }
}
describe('분석 소비자는 기존 run의 권리·lease 판단을 유지한다', () => {
  it('앞의 금지 작업이 한도를 채워도 cursor가 뒤의 허용 작업으로 진행하고 끝에서 wrap한다', async () => {
    const f = fixture()
    const ids = Array.from(
      { length: 5 },
      (_, index) => `00000000-0000-4000-8000-00000000070${index + 1}`,
    )
    f.list.mockImplementation(async (...args: unknown[]) => {
      const selection = args[1] as { afterJobId?: string; limit: number }
      return ids
        .filter((id) => selection.afterJobId === undefined || id > selection.afterJobId)
        .slice(0, selection.limit)
    })
    f.run.mockImplementation(async (_context, _scope, id) => {
      if (id !== ids[4]) throw new PlatformError('FORBIDDEN')
      return { state: 'completed' } as Awaited<ReturnType<DecisionAnalysisJobs['run']>>
    })
    const first = await f.service.tick(context, scope, 4)
    expect(first).toMatchObject({ blocked: 4, completed: 0, cursor: ids[3] })
    const next = await f.service.tick(context, scope, 4, first.cursor)
    expect(next).toMatchObject({ scanned: 1, completed: 1, cursor: ids[4] })
    expect((await f.service.tick(context, scope, 4, next.cursor)).blocked).toBe(4)
  })
  it('현재 DB 요청자 범위만 찾고 source processing 거부가 다른 작업을 막지 않는다', async () => {
    const f = fixture(),
      result = await f.service.tick(context, scope)
    expect(f.list).toHaveBeenCalledWith(scope, {
      requestedBy: requester,
      at: context.now.toISOString(),
      limit: 4,
    })
    expect(result).toMatchObject({
      status: 'processed',
      scanned: 2,
      completed: 1,
      blocked: 1,
      pending: 0,
    })
    expect(result).not.toHaveProperty('result')
    expect(result).not.toHaveProperty('input')
    expect(f.run).toHaveBeenCalledTimes(2)
  })
  it('고객 mode 또는 현재 조직 write 거부에서는 실행을 호출하지 않는다', async () => {
    const f = fixture()
    await expect(f.service.tick(context, { ...scope, dataMode: 'customer' })).rejects.toMatchObject(
      { code: 'MALFORMED_REQUEST' },
    )
    f.current.mockRejectedValueOnce(new PlatformError('FORBIDDEN'))
    await expect(f.service.tick(context, scope)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(f.run).not.toHaveBeenCalled()
  })
  it('일시적 경합은 집계하지만 integrity 오류를 성공으로 숨기지 않는다', async () => {
    const f = fixture()
    f.run.mockRejectedValueOnce(new PlatformError('REVISION_CONFLICT'))
    expect((await f.service.tick(context, scope)).conflicts).toBe(1)
    f.run.mockRejectedValueOnce(new PlatformError('INTEGRITY_VIOLATION'))
    await expect(f.service.tick(context, scope)).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
  })
})
