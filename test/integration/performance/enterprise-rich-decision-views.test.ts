import { afterEach, expect, it, vi } from 'vitest'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { randomUUID } from 'node:crypto'
import { cpus, freemem, totalmem } from 'node:os'
import { createDecisionWorkflowPostgres } from '../../support/decision-workflow-postgres'
import { createDecisionPlanningBrowserFixture } from '../../support/decision-workspace-browser-fixture'
import { createInvestmentCommandOptionsFixture } from '../../support/investment-command-options'
import { createDecisionFollowupSqlFixture } from '../../support/decision-followup-sql'
import { callRoute, type RouteResponse } from '../../support/http'
import { USER_ID } from '../../support/platform-db'
import { createEnterpriseDecisionViewRoutes } from '@/infrastructure/http/routes/enterprise-decision-views-api'
import { createDecisionReviewViewRoute } from '@/infrastructure/http/routes/enterprise-decision-review-view-api'
import { createDecisionFollowupViewRoute } from '@/infrastructure/http/routes/enterprise-decision-followup-view-api'
import { PrepareSyntheticCompanySettings } from '@/application/enterprise/use-cases/prepare-synthetic-company-settings'
import { createFixedSyntheticCompanyProfiles } from '@/infrastructure/enterprise/fixed-synthetic-company-profiles'
import { syntheticCompanySettingsCodec } from '@/infrastructure/persistence/synthetic-company-settings-schema'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'
import type { DecisionFollowupView } from '@/application/enterprise/dtos/decision-followup'
import { readonlyQuerySnapshotDiagnostics } from '@/infrastructure/db/readonly-query-snapshot'
import { richFixedCore, type RichFixedCoreKind } from '../../support/decision-rich-fixed-core'

const owned = vi.hoisted(() => ({
  databases: [] as Awaited<ReturnType<typeof createDecisionWorkflowPostgres>>[],
  queries: [] as string[],
}))
vi.mock('../../support/db', () => ({
  createTestDatabase: async (onQuery?: (query: string) => void) => {
    const db = await createDecisionWorkflowPostgres((query) => {
      owned.queries.push(query)
      onQuery?.(query)
    })
    owned.databases.push(db)
    return db
  },
}))
afterEach(async () => {
  readonlyQuerySnapshotDiagnostics.report = undefined
  for (const database of owned.databases.splice(0)) await database.close()
})
const enabled =
  !!process.env.ENTERPRISE_DECISION_RICH_PROFILE && !!process.env.ENTERPRISE_TEST_POSTGRES_PORT

function topSignatures(items: readonly { sql: string; count: number }[]) {
  const counts = new Map<string, number>()
  for (const item of items) {
    const sql = item.sql.replace(/\s+/g, ' ').trim()
    counts.set(sql, (counts.get(sql) ?? 0) + item.count)
  }
  return [...counts]
    .map(([sql, count]) => ({ sql, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12)
}

async function profile(
  name: string,
  reads: readonly {
    label: string
    fixedKind: RichFixedCoreKind
    expectedFixed: object
    read: () => Promise<RouteResponse>
  }[],
) {
  const native = owned.databases.at(-1)!,
    counts = async () =>
      (
        await native.pool.query(
          'select (select count(*) from audit_events)::text audits,(select count(*) from enterprise_workflow_revisions)::text revisions,(select count(*) from enterprise_analysis_job_results)::text receipts',
        )
      ).rows[0]!
  const before = await counts()
  const snapshots: Parameters<NonNullable<typeof readonlyQuerySnapshotDiagnostics.report>>[0][] = []
  readonlyQuerySnapshotDiagnostics.report = (value) => snapshots.push(value)
  const metrics: {
    label: string
    phase: string
    durationMs: number
    payloadBytes: number
    snapshots: number
    hits: number
    misses: number
    executedSqlCount: number
    fixedProofHits: number
    fixedProofMisses: number
    topSqlSignatures: { sql: string; count: number }[]
    cacheResetSignatures: { sql: string; count: number }[]
  }[] = []
  for (const route of reads) {
    let firstFixed: unknown
    for (let index = 0; index < 4; index++) {
      snapshots.length = 0
      owned.queries.length = 0
      process.stdout.write(
        JSON.stringify({
          richReadStart: { profile: name, label: route.label, index, at: new Date().toISOString() },
        }) + '\n',
      )
      const start = performance.now(),
        result = await route.read()
      const durationMs = performance.now() - start
      process.stdout.write(
        JSON.stringify({
          richReadEnd: {
            profile: name,
            label: route.label,
            index,
            at: new Date().toISOString(),
            durationMs,
            status: result.status,
            executedSqlCount: owned.queries.length,
          },
        }) + '\n',
      )
      expect(result.status, JSON.stringify({ label: route.label, body: result.body })).toBe(200)
      expect(result.headers.get('Cache-Control')).toBe('private, no-store')
      const fixed = richFixedCore(route.fixedKind, result.body)
      expect(fixed).toMatchObject(route.expectedFixed)
      if (index === 0) firstFixed = fixed
      else expect(fixed).toEqual(firstFixed)
      metrics.push({
        label: route.label,
        phase: index === 0 ? 'first_after_seed' : 'warm_sequential',
        durationMs,
        payloadBytes: Buffer.byteLength(JSON.stringify(result.body)),
        snapshots: snapshots.length,
        hits: snapshots.reduce((sum, value) => sum + value.hits, 0),
        misses: snapshots.reduce((sum, value) => sum + value.misses, 0),
        executedSqlCount: owned.queries.length,
        fixedProofHits: snapshots.reduce((sum, value) => sum + value.fixedProofHits, 0),
        fixedProofMisses: snapshots.reduce((sum, value) => sum + value.fixedProofMisses, 0),
        topSqlSignatures: topSignatures(owned.queries.map((sql) => ({ sql, count: 1 }))),
        cacheResetSignatures: topSignatures(snapshots.flatMap((value) => value.resets)),
      })
    }
  }
  expect(await counts()).toEqual(before)
  await native.pool.query(
    "update memberships set status='removed',removed_at=now() where user_id=$1",
    [USER_ID],
  )
  for (const route of reads) {
    const denied = await route.read()
    expect(denied.status).toBe(404)
    expect(JSON.stringify(denied.body)).not.toContain('inputManifest')
    expect(JSON.stringify(denied.body)).not.toContain('alternativeResults')
  }
  expect(await counts()).toEqual(before)
  const result = {
    profile: name,
    postgresDatabase: native.databaseName,
    cpus: cpus().length,
    cpuModel: cpus()[0]?.model,
    totalMemoryBytes: totalmem(),
    freeMemoryBytes: freemem(),
    actualCustomer: false,
    coldMeaning: 'first factory GET after seed; no OS/DB cache flush',
    concurrency: 1,
    warmSamplesPerEndpoint: 3,
    targetSatisfied: false,
    complete50BusinessPerformance: false,
    noWrites: true,
    currentMembershipRemovalDenied: true,
    metrics,
  }
  const folder = resolve(
    '.data/enterprise-test-runs',
    process.env.ENTERPRISE_TEST_STORAGE_RUN_ID ?? 'dwi45-unassigned',
    'decision-view-performance',
  )
  await mkdir(folder, { recursive: true })
  await writeFile(resolve(folder, `${name}-result.json`), JSON.stringify(result, null, 2) + '\n')
  process.stdout.write(JSON.stringify({ richDecisionProfile: result }) + '\n')
}

it.skipIf(!enabled)(
  'rich D02 정상 고정 모델·저장 receipt의 workspace/status/receipt GET을 실제 PG에서 계측합니다',
  async () => {
    const f = await createDecisionPlanningBrowserFixture()
    try {
      const params = {
          organizationId: f.bootstrap.scope.organizationId,
          caseId: f.bootstrap.caseId,
        },
        base = `/api/organizations/${params.organizationId}/enterprise`
      const fixed = await f.unitOfWork.readSnapshot((tx) =>
        tx.evaluations.getWorkflowById(f.bootstrap.scope, f.bootstrap.evaluationRunId),
      )
      const queued = await callRoute(
        f.analysisJobs.analysisJobsEnqueue,
        f.f.request(
          `${base}/decision-cases/${params.caseId}/analysis-jobs`,
          'POST',
          {
            dataMode: 'demo',
            expectedCaseRevisionId: fixed!.caseRevisionId,
            evaluationRunId: fixed!.id,
            evaluationFingerprint: fixed!.document.fingerprint,
            analysisKind: 'cost_graphs',
            parameters: { axis: 'none', values: [], searchResolution: null },
          },
          randomUUID(),
        ),
        params,
      )
      expect(queued.status).toBe(202)
      const jobId = (queued.body as DecisionAnalysisJobView).jobId,
        jobParams = { organizationId: params.organizationId, jobId },
        jobPath = `${base}/analysis-jobs/${jobId}`
      const completed = await callRoute(
        f.analysisJobs.analysisJobsRun,
        f.f.request(`${jobPath}/run`, 'POST', { dataMode: 'demo' }),
        jobParams,
      )
      expect(completed.status).toBe(200)
      expect((completed.body as DecisionAnalysisJobView).state).toBe('completed')
      const views = createEnterpriseDecisionViewRoutes(f.deps)
      await profile('rich-d02-model-receipt', [
        {
          label: 'D02 workspace',
          fixedKind: 'workspace',
          expectedFixed: {
            context: { evaluationRunId: fixed!.id },
            basis: { fingerprint: fixed!.document.fingerprint },
          },
          read: () =>
            callRoute(
              views.decisionWorkspaceRead,
              f.f.request(
                `${base}/views/decision-cases/${params.caseId}?dataMode=demo&evaluationRunId=${fixed!.id}`,
              ),
              params,
            ),
        },
        {
          label: 'D02 analysis status',
          fixedKind: 'status',
          expectedFixed: { context: { evaluationRunId: fixed!.id }, cost: { jobId } },
          read: () =>
            callRoute(
              f.analysisJobs.analysisJobsStatus,
              f.f.request(
                `${base}/decision-cases/${params.caseId}/analysis-jobs?dataMode=demo&evaluationRunId=${fixed!.id}`,
              ),
              params,
            ),
        },
        {
          label: 'D02 stored receipt',
          fixedKind: 'receipt',
          expectedFixed: {
            jobId,
            inputHash: (completed.body as DecisionAnalysisJobView).inputHash,
          },
          read: () =>
            callRoute(
              f.analysisJobs.analysisJobsRead,
              f.f.request(`${jobPath}?dataMode=demo`),
              jobParams,
            ),
        },
      ])
    } finally {
      await f.close()
    }
  },
  300000,
)

it.skipIf(!enabled)(
  'rich D03 정상 양수 승인·예약과 기존 native mapping을 실제 PG에서 계측합니다',
  async () => {
    const f = await createInvestmentCommandOptionsFixture()
    try {
      const selected = await f.post(f.routes.portfolioDecide, 'decisions', {
        ...f.fixed,
        reason: '합성 성능 시험의 고정 선택',
        expectedCurrentDecisionId: null,
      })
      expect(selected.status).toBe(201)
      const approved = await f.post(f.routes.portfolioAuthorize, 'authorizations', {
        ...f.fixed,
        decisionRecordId: (selected.body as { id: string }).id,
        expectedCurrentAuthorizationId: null,
        limit: { amount: '1000000000', currency: 'USD' },
        budgetBasis: 'period_cost',
        reason: '합성 current 승인/예약 성능 시험',
        conditions: ['실제 계약·지급이 아닙니다.'],
      })
      expect(approved.status).toBe(201)
      const reserved = await f.post(f.routes.portfolioBudget, 'budget-links', {
        command: 'reserve',
        expectedAuthorizationId: (approved.body as { id: string }).id,
        allocationId: randomUUID(),
        expectedCurrentLinkId: null,
        amount: { amount: '400000000', currency: 'USD' },
      })
      expect(reserved.status).toBe(201)
      const params = {
          organizationId: f.f.scope.organizationId,
          caseId: f.caseView.decisionCase.id,
        },
        route = createDecisionReviewViewRoute({
          ...f.consumerDeps,
          requestNow: () => new Date(f.f.time),
        })
      const path = `/api/organizations/${params.organizationId}/enterprise/views/decision-cases/${params.caseId}/review?${new URLSearchParams({ dataMode: 'demo', evaluationRunId: f.workflow.id, fingerprint: f.workflow.document.fingerprint })}`
      await profile('rich-d03-approval-budget', [
        {
          label: 'D03 fixed workflow/current approval-budget',
          fixedKind: 'review',
          expectedFixed: {
            evaluation: {
              id: f.workflow.id,
              document: { fingerprint: f.workflow.document.fingerprint },
            },
          },
          read: () => callRoute(route, f.f.request(path), params),
        },
        {
          label: 'P06 current command options',
          fixedKind: 'options',
          expectedFixed: {
            evaluation: {
              id: f.fixed.evaluationRunId,
              document: { fingerprint: f.fixed.fingerprint },
            },
          },
          read: f.readOptions,
        },
      ])
    } finally {
      await f.f.database.close()
    }
  },
  300000,
)

it.skipIf(!enabled)(
  'rich D04 정상 실행·고정 비교가 있는 조회를 실제 PG에서 계측합니다',
  async () => {
    const f = await createDecisionFollowupSqlFixture()
    try {
      const settings = new PrepareSyntheticCompanySettings({
        unitOfWork: f.unitOfWork,
        decisions: f.f.decisions,
        capabilities: f.deps.capabilities,
        requestNow: f.deps.requestNow,
        profiles: createFixedSyntheticCompanyProfiles([]),
        codec: syntheticCompanySettingsCodec,
        evidence: {
          uow: { run: (work) => f.unitOfWork.writeSnapshot(work) },
          hasher: f.deps.hasher,
          ids: f.deps.ids,
          clock: { now: () => f.f.getContext().now.toISOString() },
        },
      })
      const route = createDecisionFollowupViewRoute({
        ...f.deps,
        settings,
        comparisons: f.services.comparisons,
        attributions: f.services.attributions,
      })
      const path = `/api/organizations/${f.params.organizationId}/enterprise/views/decision-cases/${f.params.caseId}/follow-up?${new URLSearchParams({ dataMode: 'demo', decisionRecordId: f.f.decision.id, comparisonId: f.comparison.id })}`
      const read = () => callRoute(route, f.f.f.request(path), f.params)
      const initial = await read()
      expect(initial.status).toBe(200)
      expect((initial.body as DecisionFollowupView).comparisons.selected?.id).toBe(f.comparison.id)
      expect((initial.body as DecisionFollowupView).executionPlans).toHaveLength(1)
      await profile('rich-d04-fixed-comparison', [
        {
          label: 'D04 fixed execution/comparison',
          fixedKind: 'followup',
          expectedFixed: {
            comparison: { id: f.comparison.id, payloadHash: f.comparison.payloadHash },
          },
          read,
        },
      ])
    } finally {
      await f.close()
    }
  },
  300000,
)
