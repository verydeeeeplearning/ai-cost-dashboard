import { drizzle } from 'drizzle-orm/node-postgres'
import {
  createDecisionWorkflowPostgres,
  postgresBarrier,
  waitForPostgresLock,
} from '../../../support/decision-workflow-postgres'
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
import { ORG_ID, USER_ID } from '../../../support/platform-db'

const owned = vi.hoisted(() => ({
  databases: [] as Awaited<ReturnType<typeof createDecisionWorkflowPostgres>>[],
}))
// 정상 저장 평가 fixture를 격리 PostgreSQL에 실행하며 생성 DB는 보존합니다.
vi.mock('../../../support/db', () => ({
  createTestDatabase: async (onQuery?: (query: string) => void) => {
    const db = await createDecisionWorkflowPostgres(onQuery)
    owned.databases.push(db)
    return db
  },
}))
const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
describe.skipIf(!process.env.ENTERPRISE_TEST_POSTGRES_PORT)(
  '실제 PostgreSQL analysis lease·중복 완료',
  () => {
    let f: Awaited<ReturnType<typeof createDecisionWorkspaceBrowserFixture>>
    let uow: DrizzleEnterpriseUnitOfWork,
      jobs: DecisionAnalysisJobs,
      graph: HydrateDecisionCostGraphs
    let context: Parameters<DecisionAnalysisJobs['read']>[0], input: EnqueueDecisionAnalysisJobInput
    let now: string, actual: DecisionAnalysisJobExecutor, resolver: DecisionAnalysisInputResolver
    function make(executor = actual, unitOfWork = uow) {
      return new DecisionAnalysisJobs({
        unitOfWork,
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
        requestNow: () => new Date(now),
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
      for (const database of owned.databases.splice(0)) await database.close()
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

    it('독립 연결의 claim 잠금 경합은 한 executor·한 receipt로 수렴하고 완료 재전송은 쓰지 않습니다', async () => {
      const queued = await jobs.enqueue(context, input),
        native = owned.databases.at(-1)!
      const a = await native.pool.connect(),
        b = await native.pool.connect()
      const releaseClaim = postgresBarrier(),
        saved = postgresBarrier(),
        releaseExecute = postgresBarrier(),
        executing = postgresBarrier()
      try {
        const pid = Number((await b.query('select pg_backend_pid() as pid')).rows[0].pid)
        const unitA = new DrizzleEnterpriseUnitOfWork(drizzle({ client: a })),
          unitB = new DrizzleEnterpriseUnitOfWork(drizzle({ client: b }))
        const original = unitA.writeSnapshot.bind(unitA)
        let first = true,
          attemptsB = 0
        const originalB = unitB.writeSnapshot.bind(unitB)
        unitB.writeSnapshot = (work) =>
          originalB((tx) => {
            attemptsB++
            return work(tx)
          })
        unitA.writeSnapshot = (work) =>
          original((tx) =>
            work({
              ...tx,
              audit: {
                ...tx.audit,
                append: async (...args) => {
                  await tx.audit.append(...args)
                  if (first) {
                    first = false
                    saved.resolve()
                    await releaseClaim.promise
                  }
                },
              },
            }),
          )
        const executeA = vi.fn<DecisionAnalysisJobExecutor['execute']>(async (ctx, fixed) => {
          const result = await actual.execute(ctx, fixed)
          executing.resolve()
          await releaseExecute.promise
          return result
        })
        const executeB = vi.fn<DecisionAnalysisJobExecutor['execute']>(actual.execute)
        const jobA = make({ execute: executeA }, unitA),
          jobB = make({ execute: executeB }, unitB)
        const pendingA = jobA.run(context, scope, queued.job.jobId, randomUUID())
        await saved.promise
        const pendingB = jobB.run(context, scope, queued.job.jobId, randomUUID())
        await waitForPostgresLock(native.pool, pid)
        releaseClaim.resolve()
        await executing.promise
        expect((await pendingB).state).toBe('running')
        expect(attemptsB).toBeGreaterThan(1)
        expect(executeB).not.toHaveBeenCalled()
        releaseExecute.resolve()
        const complete = await pendingA
        expect(complete).toMatchObject({ state: 'completed', attempt: 1 })
        expect(executeA).toHaveBeenCalledTimes(1)
        expect((await counts()).results).toBe('1')
        const before = await counts()
        expect(
          await Promise.all([
            jobA.run(context, scope, queued.job.jobId, randomUUID()),
            jobB.run(context, scope, queued.job.jobId, randomUUID()),
          ]),
        ).toEqual([complete, complete])
        expect(await counts()).toEqual(before)
        await native.pool.query(
          'update memberships set roles=$1 where organization_id=$2 and user_id=$3',
          [['viewer'], ORG_ID, USER_ID],
        )
        await expect(
          jobA.run(context, scope, queued.job.jobId, randomUUID()),
        ).rejects.toMatchObject({ code: 'FORBIDDEN' })
        expect(await counts()).toEqual(before)
      } finally {
        releaseClaim.resolve()
        releaseExecute.resolve()
        a.release()
        b.release()
      }
    }, 180000)

    it('만료 lease의 새 worker 완료 뒤 늦은 완료는 덮어쓰지 않고 receipt 저장 실패는 완료·감사까지 rollback합니다', async () => {
      const queued = await jobs.enqueue(context, input)
      const ready = postgresBarrier(),
        release = postgresBarrier()
      const slow = make({
        execute: async (ctx, fixed) => {
          const value = await actual.execute(ctx, fixed)
          ready.resolve()
          await release.promise
          return value
        },
      })
      const late = slow.run(context, scope, queued.job.jobId, randomUUID())
      try {
        await ready.promise
        now = '2026-10-10T00:00:31.000Z'
        const recovered = await jobs.run(context, scope, queued.job.jobId, randomUUID())
        expect(recovered).toMatchObject({ state: 'completed', attempt: 2 })
        const before = await counts()
        release.resolve()
        expect(await late).toEqual(recovered)
        expect(await counts()).toEqual(before)
        const second = await jobs.enqueue(context, { ...input, commandId: randomUUID() })
        const beforeFailure = await counts()
        const originalInsert = DrizzleDecisionAnalysisJobRepository.prototype.insertResult
        const fail = vi
          .spyOn(DrizzleDecisionAnalysisJobRepository.prototype, 'insertResult')
          .mockImplementationOnce(async function (
            this: DrizzleDecisionAnalysisJobRepository,
            ...args
          ) {
            await originalInsert.apply(this, args)
            throw new PlatformError('INTERNAL_ERROR')
          })
        await expect(
          jobs.run(context, scope, second.job.jobId, randomUUID()),
        ).rejects.toMatchObject({ code: 'INTERNAL_ERROR' })
        expect(await counts()).toEqual({
          revisions: String(Number(beforeFailure.revisions) + 1),
          audit: String(Number(beforeFailure.audit) + 1),
          results: beforeFailure.results,
        })
        expect((await jobs.read(context, scope, second.job.jobId)).state).toBe('running')
        fail.mockRestore()
        now = '2026-10-10T00:01:02.000Z'
        expect((await jobs.run(context, scope, second.job.jobId, randomUUID())).state).toBe(
          'completed',
        )
        expect((await counts()).results).toBe('2')
      } finally {
        release.resolve()
      }
    }, 180000)
  },
)
