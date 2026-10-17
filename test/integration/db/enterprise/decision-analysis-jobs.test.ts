import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DecisionAnalysisJobs } from '@/application/enterprise/use-cases/run-decision-analysis-job'
import { HydrateDecisionCostGraphs } from '@/application/enterprise/use-cases/hydrate-decision-cost-graphs'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { PlatformError } from '@/application/platform/platform-errors'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleDecisionAnalysisJobRepository } from '@/infrastructure/db/repositories/decision-analysis-job-repository'
import {
  decisionAnalysisFixedInputSchema,
  parseDecisionAnalysisJobResult,
} from '@/infrastructure/persistence/decision-analysis-job-schema'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import type {
  DecisionAnalysisJobExecutor,
  DecisionAnalysisInputResolver,
  LegacyEnqueueDecisionAnalysisJobInput as EnqueueDecisionAnalysisJobInput,
} from '@/application/enterprise/ports/decision-analysis-executor'
import { createDecisionWorkspaceBrowserFixture } from '../../../support/decision-workspace-browser-fixture'
import { ORG_ID, USER_ID, SECOND_ORG_ID } from '../../../support/platform-db'

const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
describe('고정 SQL 평가의 analysis job lease·재시도·불변 receipt', () => {
  let f: Awaited<ReturnType<typeof createDecisionWorkspaceBrowserFixture>>
  let uow: DrizzleEnterpriseUnitOfWork, jobs: DecisionAnalysisJobs, graph: HydrateDecisionCostGraphs
  let context: Parameters<DecisionAnalysisJobs['read']>[0], input: EnqueueDecisionAnalysisJobInput
  let now: string, actual: DecisionAnalysisJobExecutor, resolver: DecisionAnalysisInputResolver
  function make(executor = actual) {
    return new DecisionAnalysisJobs({
      unitOfWork: uow,
      hasher: f.f.deps.hasher,
      ids: f.f.deps.ids,
      clock: { now: () => now },
      resolver,
      executor,
      codec: {
        parseInput: (raw) => decisionAnalysisFixedInputSchema.parse(raw),
        parseResult: parseDecisionAnalysisJobResult,
      },
    })
  }
  beforeEach(async () => {
    f = await createDecisionWorkspaceBrowserFixture(true)
    uow = new DrizzleEnterpriseUnitOfWork(f.f.database.db)
    now = '2026-10-10T00:00:00.000Z'
    context = {
      actor: await f.f.deps.currentActor.current(),
      requestId: 'analysis-jobs',
      now: new Date(now),
    }
    const decisions = new EnterpriseDecisions({
      ...f.f.deps,
      unitOfWork: uow,
      capabilities: enterpriseCapabilities({
        services: true,
        tca: true,
        decisions: true,
        decision_evaluations: true,
      }),
    })
    graph = new HydrateDecisionCostGraphs({
      unitOfWork: uow,
      hasher: f.f.deps.hasher,
      workflowReader: decisions,
    })
    const evaluation = await uow.readSnapshot((tx) =>
      tx.evaluations.getWorkflowById(scope, f.bootstrap.evaluationRunId),
    )
    input = {
      scope,
      commandId: randomUUID(),
      caseId: f.bootstrap.caseId,
      expectedCaseRevisionId: evaluation!.caseRevisionId,
      evaluationRunId: evaluation!.id,
      evaluationFingerprint: evaluation!.document.fingerprint,
      analysisKind: 'cost_graphs',
      parameters: { axis: 'none', values: [], searchResolution: null },
    }
    resolver = {
      prepare: async (ctx, request) => {
        if (request.analysisKind !== 'cost_graphs') throw new PlatformError('VALIDATION_REQUIRED')
        const hydrated = await graph.execute(ctx, {
          scope: request.scope,
          caseId: request.caseId,
          evaluationRunId: request.evaluationRunId,
          ...(request.comparisonEvaluationRunId
            ? { comparisonEvaluationRunId: request.comparisonEvaluationRunId }
            : {}),
        })
        const current = hydrated.fixedSources.at(-1)!.workflow
        return {
          ...request.scope,
          caseId: request.caseId,
          caseRevisionId: current.caseRevisionId,
          evaluationRunId: current.id,
          evaluationFingerprint: current.fingerprint,
          comparisonEvaluationRunId: request.comparisonEvaluationRunId ?? null,
          comparisonEvaluationFingerprint: request.comparisonEvaluationRunId
            ? hydrated.fixedSources[0]!.workflow.fingerprint
            : null,
          sourceManifestHash: hydrated.inputManifestHash,
          engineArtifactHash: hydrated.graphs.engineArtifactHash,
          engineVersion: hydrated.graphs.engineVersion,
          policyVersion: hydrated.graphs.inputManifest.policyVersion,
          analysisKind: 'cost_graphs',
          parameters: request.parameters,
        }
      },
      requireAccess: async (ctx, fixed, tx, purpose) => {
        if (fixed.analysisKind !== 'cost_graphs') throw new PlatformError('VALIDATION_REQUIRED')
        const read = await decisions.readWorkflowEvaluationInSnapshot(
          ctx,
          {
            scope: { organizationId: fixed.organizationId, dataMode: fixed.dataMode },
            caseId: fixed.caseId,
            evaluationRunId: fixed.evaluationRunId,
          },
          { now: () => ctx.now.toISOString() },
          tx,
          purpose,
        )
        if (
          read.caseRevisionId !== fixed.caseRevisionId ||
          read.document.fingerprint !== fixed.evaluationFingerprint
        )
          throw new PlatformError('FINGERPRINT_CHANGED')
      },
    }
    actual = {
      execute: async (ctx, fixed) => {
        if (fixed.analysisKind !== 'cost_graphs') throw new PlatformError('VALIDATION_REQUIRED')
        const hydrated = await graph.execute(ctx, {
          scope: { organizationId: fixed.organizationId, dataMode: fixed.dataMode },
          caseId: fixed.caseId,
          evaluationRunId: fixed.evaluationRunId,
          ...(fixed.comparisonEvaluationRunId
            ? { comparisonEvaluationRunId: fixed.comparisonEvaluationRunId }
            : {}),
        })
        if (
          hydrated.inputManifestHash !== fixed.sourceManifestHash ||
          hydrated.graphs.engineArtifactHash !== fixed.engineArtifactHash
        )
          throw new PlatformError('FINGERPRINT_CHANGED')
        return { analysisKind: 'cost_graphs', document: hydrated.graphs }
      },
    }
    jobs = make()
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    if (f) await f.close()
  })
  async function counts() {
    const value = await f.f.database.client.query<{
      revisions: string
      results: string
      audit: string
    }>(
      "select (select count(*) from enterprise_workflow_revisions where kind='analysis_job')::text as revisions,(select count(*) from enterprise_analysis_job_results)::text as results,(select count(*) from audit_events where action like 'enterprise.analysis_job_%')::text as audit",
    )
    return value.rows[0]!
  }
  it('동일 명령은 같은 job에 수렴하고 실제 G01/G02 계산을 한 receipt에 저장하며 GET은 쓰지 않는다', async () => {
    const first = await jobs.enqueue(context, input),
      second = await jobs.enqueue(context, input)
    expect(second.job.jobId).toBe(first.job.jobId)
    const id = first.job.jobId
    await expect(
      jobs.enqueue(context, { ...input, evaluationFingerprint: 'a'.repeat(64) }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' })
    const completed = await jobs.run(context, scope, id, randomUUID())
    expect(completed).toMatchObject({ state: 'completed', attempt: 1 })
    expect(completed.result!.output.analysisKind).toBe('cost_graphs')
    if (completed.result!.output.analysisKind !== 'cost_graphs')
      throw new Error('비용 그래프가 필요합니다.')
    expect(completed.result!.output.document.result.waterfall.closingKnownPartial).toBe('12320000')
    expect(await jobs.run(context, scope, id, randomUUID())).toEqual(completed)
    const before = await counts()
    for (let i = 0; i < 3; i++) expect(await jobs.read(context, scope, id)).toEqual(completed)
    expect(await counts()).toEqual(before)
    expect(before.results).toBe('1')
    expect(
      await uow.readSnapshot((tx) =>
        tx.analysisJobs!.latest(scope, {
          caseId: input.caseId,
          evaluationRunId: input.evaluationRunId,
          analysisKind: 'cost_graphs',
        }),
      ),
    ).toBe(id)
    await expect(
      jobs.read(context, { ...scope, organizationId: SECOND_ORG_ID }, id),
    ).rejects.toThrow()
  })
  it('lease가 만료되어 새 worker가 완료한 뒤 늦게 끝난 worker는 receipt를 덮어쓰지 않는다', async () => {
    const queued = await jobs.enqueue(context, input)
    let release!: () => void, started!: () => void, rejectStarted!: (error: unknown) => void
    const gate = new Promise<void>((resolve) => {
        release = resolve
      }),
      ready = new Promise<void>((resolve, reject) => {
        started = resolve
        rejectStarted = reject
      })
    const slow = make({
      execute: async (ctx, fixed) => {
        const result = await actual.execute(ctx, fixed)
        started()
        await gate
        return result
      },
    })
    const late = slow.run(context, scope, queued.job.jobId, randomUUID())
    void late.then(
      (value) => rejectStarted(new Error(`실행 시작 전에 작업이 끝났습니다: ${value.state}`)),
      rejectStarted,
    )
    await ready
    now = '2026-10-10T00:00:31.000Z'
    const recovered = await jobs.run(context, scope, queued.job.jobId, randomUUID())
    expect(recovered).toMatchObject({ state: 'completed', attempt: 2 })
    release()
    expect(await late).toEqual(recovered)
    expect((await counts()).results).toBe('1')
  })
  it('부분 계산 실패는1초·2초 지연 뒤 최대3회만 시도하고 실패 receipt를 만들지 않는다', async () => {
    const queued = await jobs.enqueue(context, input)
    const execute = vi.fn(async () => {
      throw new Error('합성 실행 실패')
    })
    const failing = make({ execute })
    const first = await failing.run(context, scope, queued.job.jobId, randomUUID())
    expect(first).toMatchObject({
      state: 'queued',
      attempt: 1,
      availableAt: '2026-10-10T00:00:01.000Z',
    })
    expect((await failing.run(context, scope, queued.job.jobId, randomUUID())).attempt).toBe(1)
    now = first.availableAt
    const second = await failing.run(context, scope, queued.job.jobId, randomUUID())
    expect(second).toMatchObject({
      state: 'queued',
      attempt: 2,
      availableAt: '2026-10-10T00:00:03.000Z',
    })
    now = second.availableAt
    expect(await failing.run(context, scope, queued.job.jobId, randomUUID())).toMatchObject({
      state: 'failed',
      attempt: 3,
      result: null,
    })
    await failing.run(context, scope, queued.job.jobId, randomUUID())
    expect(execute).toHaveBeenCalledTimes(3)
    expect((await counts()).results).toBe('0')
  })
  it('실제 계산 중 취소한 작업은 지연 완료가 성공 결과를 발행하지 못한다', async () => {
    const queued = await jobs.enqueue(context, input)
    let release!: () => void, started!: () => void, rejectStarted!: (error: unknown) => void
    const gate = new Promise<void>((resolve) => {
        release = resolve
      }),
      ready = new Promise<void>((resolve, reject) => {
        started = resolve
        rejectStarted = reject
      })
    const slow = make({
      execute: async (ctx, fixed) => {
        const result = await actual.execute(ctx, fixed)
        started()
        await gate
        return result
      },
    })
    const pending = slow.run(context, scope, queued.job.jobId, randomUUID())
    void pending.then(
      (value) => rejectStarted(new Error(`실행 시작 전에 작업이 끝났습니다: ${value.state}`)),
      rejectStarted,
    )
    await ready
    expect(await jobs.cancel(context, scope, queued.job.jobId)).toMatchObject({
      state: 'cancelled',
      result: null,
    })
    release()
    expect(await pending).toMatchObject({ state: 'cancelled', result: null })
    expect((await counts()).results).toBe('0')
  })
  it('성공 결과 저장이 실패하면 완료 개정과 감사도 rollback하고 만료 lease로 다시 실행한다', async () => {
    const queued = await jobs.enqueue(context, input)
    const spy = vi
      .spyOn(DrizzleDecisionAnalysisJobRepository.prototype, 'insertResult')
      .mockRejectedValueOnce(new Error('합성 저장 실패'))
    await expect(jobs.run(context, scope, queued.job.jobId, randomUUID())).rejects.toThrow(
      '합성 저장 실패',
    )
    expect(await jobs.read(context, scope, queued.job.jobId)).toMatchObject({
      state: 'running',
      attempt: 1,
      result: null,
    })
    expect(await counts()).toMatchObject({ revisions: '2', results: '0', audit: '2' })
    spy.mockRestore()
    now = '2026-10-10T00:00:31.000Z'
    expect(await jobs.run(context, scope, queued.job.jobId, randomUUID())).toMatchObject({
      state: 'completed',
      attempt: 2,
    })
    expect((await counts()).results).toBe('1')
  })
  it('계산 후 현재 자료 권한을 회수하면 완료 저장과 GET이 모두 차단된다', async () => {
    const queued = await jobs.enqueue(context, input)
    const revoke = make({
      execute: async (ctx, fixed) => {
        const result = await actual.execute(ctx, fixed)
        await f.f.database.client.query(
          "update memberships set roles=array['viewer'] where organization_id=$1 and user_id=$2",
          [ORG_ID, USER_ID],
        )
        return result
      },
    })
    await expect(revoke.run(context, scope, queued.job.jobId, randomUUID())).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    await expect(jobs.read(context, scope, queued.job.jobId)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    expect((await counts()).results).toBe('0')
  })
})
