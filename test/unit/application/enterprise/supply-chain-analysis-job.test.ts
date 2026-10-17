import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DecisionAnalysisJobs } from '@/application/enterprise/use-cases/run-decision-analysis-job'
import {
  createSupplyChainDraftInput,
  hydrateSupplyChainInput,
} from '@/application/enterprise/supply-chain-draft'
import { createSupplyChainComparison } from '@/application/enterprise/supply-chain-comparison'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type {
  EnterpriseReadPorts,
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { DecisionWorkflowIdentity } from '@/domain/enterprise/decision-workflow'
import type { DecisionAnalysisJobRevision } from '@/domain/enterprise/analysis-job'
import type { DecisionAnalysisJobResult } from '@/application/enterprise/dtos/decision-analysis-jobs'
import {
  decisionAnalysisFixedInputSchema,
  parseDecisionAnalysisJobResult,
} from '@/infrastructure/persistence/decision-analysis-job-schema'
import { caseRevision, makeAlternative, uid } from '../../domain/enterprise/decision-fixtures'

const hasher = {
  sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
}
async function fixture() {
  const input = await createSupplyChainDraftInput(
    hasher,
    {
      contractVersion: 'token-supply-chain/1',
      caseRevision,
      alternatives: [makeAlternative(6), makeAlternative(8)],
      evidence: [],
      publicEvidence: [],
      observationCosts: [],
      registeredResults: [],
      capacity: null,
      contractCash: null,
    },
    { engineArtifactHash: 'd'.repeat(64), scenarioIds: [], scenarioSelection: 'automatic' },
  )
  const context: RequestContext = {
    actor: {
      kind: 'user',
      userId: uid(81),
      verifiedEmail: null,
      memberships: [{ organizationId: input.organizationId, roles: ['admin'] }],
      platformRoles: [],
    },
    requestId: uid(82),
    now: new Date('2026-10-13T00:00:00.000Z'),
  }
  const identities = new Map<string, DecisionWorkflowIdentity>()
  const revisions = new Map<string, DecisionAnalysisJobRevision>()
  const results = new Map<string, DecisionAnalysisJobResult>()
  let activeWrites = 0,
    next = 100
  const requireAccess = vi.fn(async () => {})
  const tx = {
    currentAccess: {
      requireReadAccess: vi.fn(async () => ({ ...context.actor })),
      requireWriteAccess: vi.fn(async () => ({ ...context.actor })),
    },
    workflow: {
      getById: async (_scope: unknown, id: string) => identities.get(id) ?? null,
      getRevision: async (_scope: unknown, id: string) => revisions.get(id) ?? null,
      findByNaturalKey: async (_scope: unknown, _kind: unknown, key: string) =>
        [...identities.values()].find((v) => v.naturalKey === key) ?? null,
      insert: async (value: DecisionWorkflowIdentity) => {
        identities.set(value.id, value)
      },
      appendRevision: async (
        _scope: unknown,
        data: {
          revision: DecisionAnalysisJobRevision
          expectedRevisionId: string | null
          expectedGeneration: number
        },
      ) => {
        const value = data.revision,
          identity = identities.get(value.entityId)
        if (
          !identity ||
          identity.currentRevisionId !== data.expectedRevisionId ||
          identity.generation !== data.expectedGeneration
        )
          return false
        revisions.set(value.id, value)
        identities.set(value.entityId, {
          ...identity,
          currentRevisionId: value.id,
          generation: value.revisionNo,
        })
        return true
      },
    },
    analysisJobs: {
      getResult: async (_scope: unknown, id: string) => results.get(id) ?? null,
      insertResult: async (result: DecisionAnalysisJobResult) => {
        results.set(result.jobId, result)
      },
    },
    audit: { append: vi.fn(async () => {}) },
  } as unknown as EnterpriseTransactionalPorts
  const uow = {
    readSnapshot: async <T>(work: (ports: EnterpriseReadPorts) => Promise<T>) => work(tx),
    writeSnapshot: async <T>(work: (ports: EnterpriseTransactionalPorts) => Promise<T>) => {
      activeWrites++
      try {
        return await work(tx)
      } finally {
        activeWrites--
      }
    },
  } as EnterpriseUnitOfWork
  const prepare = vi.fn(async () => {
    expect(activeWrites).toBe(0)
    return input
  })
  const execute = vi.fn(async () => {
    expect(activeWrites).toBe(0)
    return {
      analysisKind: 'supply_chain_comparison' as const,
      document: await createSupplyChainComparison(
        hasher,
        hydrateSupplyChainInput(input.canonicalInput),
      ),
    }
  })
  const clockState = { now: context.now }
  const clock = { now: vi.fn(() => clockState.now.toISOString()) }
  const jobs = new DecisionAnalysisJobs({
    unitOfWork: uow,
    hasher,
    ids: { next: () => uid(next++) },
    clock,
    resolver: { prepare, requireAccess },
    executor: { execute },
    codec: {
      parseInput: (raw) => decisionAnalysisFixedInputSchema.parse(raw),
      parseResult: parseDecisionAnalysisJobResult,
    },
  })
  const request = {
    scope: { organizationId: input.organizationId, dataMode: input.dataMode },
    contractVersion: 'token-supply-chain/1' as const,
    commandId: uid(80),
    caseId: input.caseId,
    expectedCaseRevisionId: input.caseRevisionId,
    expectedCostBasis: 'period_cost' as const,
    analysisKind: 'supply_chain_comparison' as const,
  }
  return {
    jobs,
    request,
    context,
    prepare,
    execute,
    requireAccess,
    identities,
    revisions,
    results,
    clock,
    clockState,
    tx,
  }
}

function observe<T>(promise: Promise<T>) {
  const outcome = { settled: false, value: null as T | null, error: null as unknown }
  void promise.then(
    (value) => {
      outcome.settled = true
      outcome.value = value
    },
    (error: unknown) => {
      outcome.settled = true
      outcome.error = error
    },
  )
  return outcome
}

afterEach(() => {
  if (vi.isFakeTimers()) {
    vi.clearAllTimers()
    vi.useRealTimers()
  }
})

describe('기존 lease를 재사용하는 공급망 초안 작업', () => {
  it('omitted를 정규화 중 []로 바꾸지 않고 같은 key의 explicit[] 변경은 거부합니다', async () => {
    const f = await fixture()
    const queued = await f.jobs.enqueue(f.context, f.request)
    const calls: readonly unknown[][] = f.prepare.mock.calls
    expect(calls[0]?.[1]).not.toHaveProperty('scenarioIds')
    await expect(
      f.jobs.enqueue(f.context, { ...f.request, scenarioIds: [] }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' })
    expect((await f.jobs.enqueue(f.context, f.request)).job.jobId).toBe(queued.job.jobId)
    expect(f.prepare).toHaveBeenCalledTimes(1)
  })
  it('자연 key 재시도·null 평가·새 result2를 보존하고 hydrate와 공급 계산은 쓰기 밖에서 수행합니다', async () => {
    const f = await fixture()
    const queued = await f.jobs.enqueue(f.context, f.request)
    const replay = await f.jobs.enqueue(f.context, f.request)
    expect(replay).toMatchObject({ replayed: true, job: { jobId: queued.job.jobId } })
    expect(queued.job.input.evaluationRunId).toBeNull()
    expect(f.prepare).toHaveBeenCalledTimes(1)
    await expect(
      f.jobs.enqueue(f.context, { ...f.request, expectedCostBasis: 'cash' }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' })
    const completed = await f.jobs.run(f.context, f.request.scope, queued.job.jobId, uid(83))
    expect(completed).toMatchObject({
      state: 'completed',
      result: {
        version: 2,
        analysisKind: 'supply_chain_comparison',
        output: { document: { selectionRecommended: false, availability: 'partial' } },
      },
    })
    expect(f.results.size).toBe(1)
    expect(f.execute).toHaveBeenCalledTimes(1)
    expect([...f.identities.values()][0]?.naturalKey).toBe(`analysis-job/2:${uid(81)}:${uid(80)}`)
    await expect(f.jobs.cancel(f.context, f.request.scope, queued.job.jobId)).rejects.toMatchObject(
      { code: 'REVISION_CONFLICT' },
    )
  })
  it('접수 이후 원천 권리 회수는 재시도와 claim을 막고 queued 원본을 보존합니다', async () => {
    const f = await fixture()
    const queued = await f.jobs.enqueue(f.context, f.request)
    f.requireAccess.mockRejectedValue(new PlatformError('EVIDENCE_ACCESS_REVOKED'))
    await expect(f.jobs.enqueue(f.context, f.request)).rejects.toMatchObject({
      code: 'EVIDENCE_ACCESS_REVOKED',
    })
    await expect(
      f.jobs.run(f.context, f.request.scope, queued.job.jobId, uid(83)),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    expect(f.execute).not.toHaveBeenCalled()
    expect(f.revisions.size).toBe(1)
    expect(f.results.size).toBe(0)
    expect(await hasher.sha256Hex(canonicalJson(queued.job.input))).toBe(queued.job.inputHash)
  })

  it('응답 없는 실행은 lease30초에서 벗어나고1초·2초 뒤 최대3회만 재시도합니다', async () => {
    const f = await fixture()
    const queued = await f.jobs.enqueue(f.context, f.request)
    vi.useFakeTimers()
    f.execute.mockImplementation(() => new Promise(() => {}))
    for (let attempt = 1; attempt <= 3; attempt++) {
      const pending = observe(f.jobs.run(f.context, f.request.scope, queued.job.jobId, uid(83)))
      await vi.advanceTimersByTimeAsync(0)
      expect(f.execute).toHaveBeenCalledTimes(attempt)
      f.clockState.now = new Date(f.clockState.now.getTime() + 30_000)
      await vi.advanceTimersByTimeAsync(30_000)
      expect(pending.settled).toBe(true)
      expect(pending.error).toBeNull()
      expect(pending.value).toMatchObject({
        state: attempt < 3 ? 'queued' : 'failed',
        attempt,
        errorCode: 'ANALYSIS_EXECUTION_TIMEOUT',
        result: null,
      })
      expect(f.results.size).toBe(0)
      expect(vi.getTimerCount()).toBe(0)
      if (attempt < 3) {
        const next = pending.value!
        expect(Date.parse(next.availableAt) - f.clockState.now.getTime()).toBe(attempt * 1000)
        expect(
          (await f.jobs.run(f.context, f.request.scope, queued.job.jobId, uid(83))).attempt,
        ).toBe(attempt)
        f.clockState.now = new Date(next.availableAt)
      }
    }
    expect((await f.jobs.run(f.context, f.request.scope, queued.job.jobId, uid(83))).state).toBe(
      'failed',
    )
    expect(f.execute).toHaveBeenCalledTimes(3)
  })

  it('claim을 마친 뒤 이미 지난10초를 빼고 남은20초만 기다립니다', async () => {
    const f = await fixture()
    const queued = await f.jobs.enqueue(f.context, f.request),
      start = f.clockState.now.getTime()
    vi.useFakeTimers()
    f.clock.now
      .mockReturnValueOnce(new Date(start).toISOString())
      .mockReturnValueOnce(new Date(start + 10_000).toISOString())
    f.execute.mockImplementation(() => new Promise(() => {}))
    const pending = observe(f.jobs.run(f.context, f.request.scope, queued.job.jobId, uid(83)))
    await vi.advanceTimersByTimeAsync(0)
    expect(f.execute).toHaveBeenCalledTimes(1)
    f.clockState.now = new Date(start + 29_999)
    await vi.advanceTimersByTimeAsync(19_999)
    expect(pending.settled).toBe(false)
    f.clockState.now = new Date(start + 30_000)
    await vi.advanceTimersByTimeAsync(1)
    expect(pending.settled).toBe(true)
    expect(pending.value).toMatchObject({
      state: 'queued',
      errorCode: 'ANALYSIS_EXECUTION_TIMEOUT',
    })
  })

  it.each(['resolve', 'reject'] as const)(
    'timeout 뒤 늦은 %s는 결과·개정·감사를 추가하지 않습니다',
    async (late) => {
      const f = await fixture(),
        output = await f.execute()
      const queued = await f.jobs.enqueue(f.context, f.request)
      let resolve!: (value: typeof output) => void, reject!: (error: unknown) => void
      const gate = new Promise<typeof output>((yes, no) => {
        resolve = yes
        reject = no
      })
      vi.useFakeTimers()
      f.execute.mockImplementation(() => gate)
      const pending = observe(f.jobs.run(f.context, f.request.scope, queued.job.jobId, uid(83)))
      await vi.advanceTimersByTimeAsync(0)
      expect(f.execute).toHaveBeenCalledTimes(2)
      f.clockState.now = new Date(f.clockState.now.getTime() + 30_000)
      await vi.advanceTimersByTimeAsync(30_000)
      expect(pending.settled).toBe(true)
      expect(pending.value).toMatchObject({
        state: 'queued',
        errorCode: 'ANALYSIS_EXECUTION_TIMEOUT',
      })
      const revisionCount = f.revisions.size,
        auditCount = vi.mocked(f.tx.audit.append).mock.calls.length
      if (late === 'resolve') resolve(output)
      else reject(new Error('늦은 합성 실행 실패'))
      await vi.advanceTimersByTimeAsync(0)
      expect(f.revisions.size).toBe(revisionCount)
      expect(vi.mocked(f.tx.audit.append)).toHaveBeenCalledTimes(auditCount)
      expect(f.results.size).toBe(0)
      expect(vi.getTimerCount()).toBe(0)
    },
  )

  it.each(['cancel', 'new_worker', 'new_head'] as const)(
    'timeout은 %s 이후의 현재 head를 덮어쓰지 않습니다',
    async (change) => {
      const f = await fixture(),
        normal = f.execute.getMockImplementation()!
      const queued = await f.jobs.enqueue(f.context, f.request)
      vi.useFakeTimers()
      f.execute.mockImplementationOnce(() => new Promise(() => {})).mockImplementation(normal)
      const pending = observe(f.jobs.run(f.context, f.request.scope, queued.job.jobId, uid(83)))
      await vi.advanceTimersByTimeAsync(0)
      expect(f.execute).toHaveBeenCalledTimes(1)
      if (change === 'cancel') await f.jobs.cancel(f.context, f.request.scope, queued.job.jobId)
      f.clockState.now = new Date(f.clockState.now.getTime() + 30_000)
      if (change === 'new_worker')
        await f.jobs.run(f.context, f.request.scope, queued.job.jobId, uid(84))
      if (change === 'new_head') {
        const identity = f.identities.get(queued.job.jobId)!,
          previous = f.revisions.get(identity.currentRevisionId!)!
        const body = {
          ...previous,
          id: uid(700),
          parentRevisionId: previous.id,
          revisionNo: previous.revisionNo + 1,
        }
        const { payloadHash: omitted, ...raw } = body
        void omitted
        const next = { ...body, payloadHash: await hasher.sha256Hex(canonicalJson(raw)) }
        f.revisions.set(next.id, next)
        f.identities.set(identity.id, {
          ...identity,
          currentRevisionId: next.id,
          generation: next.revisionNo,
        })
      }
      const head = f.identities.get(queued.job.jobId)!.currentRevisionId,
        revisionCount = f.revisions.size,
        resultCount = f.results.size,
        auditCount = vi.mocked(f.tx.audit.append).mock.calls.length
      await vi.advanceTimersByTimeAsync(30_000)
      expect(pending.settled).toBe(true)
      expect(pending.error).toBeNull()
      expect(f.identities.get(queued.job.jobId)!.currentRevisionId).toBe(head)
      expect(f.revisions.size).toBe(revisionCount)
      expect(f.results.size).toBe(resultCount)
      expect(vi.mocked(f.tx.audit.append)).toHaveBeenCalledTimes(auditCount)
    },
  )

  it('timeout 뒤에도 현재 원천 처리 권리가 회수되면 실패 개정조차 저장하지 않습니다', async () => {
    const f = await fixture(),
      queued = await f.jobs.enqueue(f.context, f.request)
    vi.useFakeTimers()
    f.execute.mockImplementation(() => new Promise(() => {}))
    const pending = observe(f.jobs.run(f.context, f.request.scope, queued.job.jobId, uid(83)))
    await vi.advanceTimersByTimeAsync(0)
    expect(f.execute).toHaveBeenCalledTimes(1)
    f.requireAccess.mockRejectedValue(new PlatformError('EVIDENCE_ACCESS_REVOKED'))
    f.clockState.now = new Date(f.clockState.now.getTime() + 30_000)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(pending.settled).toBe(true)
    expect(pending.error).toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    expect(f.revisions.size).toBe(2)
    expect(f.results.size).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('lease 안의 성공은 타이머를 남기지 않고 나중에도 완료를 바꾸지 않습니다', async () => {
    const f = await fixture(),
      queued = await f.jobs.enqueue(f.context, f.request)
    vi.useFakeTimers()
    const completed = await f.jobs.run(f.context, f.request.scope, queued.job.jobId, uid(83))
    expect(completed.state).toBe('completed')
    expect(vi.getTimerCount()).toBe(0)
    const revisionCount = f.revisions.size
    await vi.advanceTimersByTimeAsync(60_000)
    expect(f.revisions.size).toBe(revisionCount)
    expect(f.results.size).toBe(1)
  })
})
