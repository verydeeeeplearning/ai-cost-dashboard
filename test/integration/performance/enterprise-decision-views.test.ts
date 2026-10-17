import { afterEach, expect, it, vi } from 'vitest'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { cpus, freemem, platform, release, totalmem } from 'node:os'
import { performance } from 'node:perf_hooks'
import { createDecisionWorkflowPostgres } from '../../support/decision-workflow-postgres'
import {
  createDecisionViewsLoadFixture,
  type DecisionViewLoadScreen,
} from '../../support/decision-views-load'
import type { DecisionHomeDto } from '@/application/enterprise/dtos/decision-home'
import type { DecisionWorkspaceDto } from '@/application/enterprise/dtos/decision-workspace'
import { USER_ID } from '../../support/platform-db'
import { readonlyQuerySnapshotDiagnostics } from '@/infrastructure/db/readonly-query-snapshot'

const owned = vi.hoisted(() => ({
  databases: [] as Awaited<ReturnType<typeof createDecisionWorkflowPostgres>>[],
}))
vi.mock('../../support/db', () => ({
  createTestDatabase: async (onQuery?: (query: string) => void) => {
    const database = await createDecisionWorkflowPostgres(onQuery)
    owned.databases.push(database)
    return database
  },
}))
afterEach(async () => {
  readonlyQuerySnapshotDiagnostics.report = undefined
  for (const database of owned.databases.splice(0)) await database.close()
})
const mode = process.env.ENTERPRISE_DECISION_LOAD_MODE
const screens: DecisionViewLoadScreen[] = ['D01', 'D02', 'D03', 'D04']
/** 일반 coverage의 미실행은 성능 PASS가 아닙니다. 격리 PG와 명시 smoke/full 명령의 기록이 필요합니다. */
it.skipIf(!mode || !process.env.ENTERPRISE_TEST_POSTGRES_PORT)(
  '명시한 정상 daily workload에서 실제 GET 부하·현재권리·무쓰기를 측정합니다',
  async () => {
    expect(['smoke', 'full']).toContain(mode)
    const full = mode === 'full',
      serviceCount = full ? 50 : 1,
      concurrency = full ? 20 : 1,
      waves = full ? 3 : 1
    const started = performance.now()
    const f = await createDecisionViewsLoadFixture(serviceCount, (value) =>
        process.stdout.write(JSON.stringify({ loadSeedProgress: value }) + '\n'),
      ),
      native = owned.databases.at(-1)!
    const seedMilliseconds = performance.now() - started
    const diagnostics: { hits: number; misses: number }[] = []
    readonlyQuerySnapshotDiagnostics.report = (value) =>
      diagnostics.push({ hits: value.hits, misses: value.misses })
    const counts = async () =>
      (
        await native.pool.query(
          'select (select count(*) from audit_events)::text audits,(select count(*) from enterprise_workflow_revisions)::text revisions,(select count(*) from enterprise_analysis_job_results)::text results,(select count(*) from enterprise_fact_records)::text facts',
        )
      ).rows[0]!
    const samples: {
      screen: DecisionViewLoadScreen
      phase: 'first_after_seed' | 'warm'
      milliseconds: number
      payloadBytes: number
      status: number
    }[] = []
    const results: {
      screen: DecisionViewLoadScreen
      cold: number
      warmP95: number
      warmP50: number
      samples: number
      drizzleLoggedStatements: number
      readonlyHits: number
      readonlyMisses: number
      topSql: { signature: string; count: number }[]
      queryCounter: Omit<ReturnType<typeof f.queryCounter.snapshot>, 'signatures'> & {
        signatures: undefined
      }
      topSignatures: ReturnType<typeof f.queryCounter.topSignatures>
    }[] = []
    const environment = {
      platform: platform(),
      release: release(),
      node: process.version,
      cpus: cpus().length,
      cpuModel: cpus()[0]?.model,
      totalMemoryBytes: totalmem(),
      freeMemoryBytes: freemem(),
      postgresDatabase: native.databaseName,
      postgresPoolMaximum: native.pool.options.max,
      auth: 'fixture current actor + real current membership gates; Clerk not measured',
      network:
        'in-process production route factories, local PG; browser/TLS/dev compile not measured',
    }
    const measure = async (
      screen: DecisionViewLoadScreen,
      phase: 'first_after_seed' | 'warm',
      index: number,
    ) => {
      process.stdout.write(
        JSON.stringify({ loadReadStart: { screen, phase, index, at: new Date().toISOString() } }) +
          '\n',
      )
      const begin = performance.now(),
        result = await f.read(screen, index)
      process.stdout.write(
        JSON.stringify({
          loadReadEnd: {
            screen,
            phase,
            index,
            at: new Date().toISOString(),
            durationMs: performance.now() - begin,
            status: result.status,
            executedSqlCount: f.queryCounter.snapshot().total,
          },
        }) + '\n',
      )
      const sample = {
        screen,
        phase,
        milliseconds: performance.now() - begin,
        payloadBytes: Buffer.byteLength(JSON.stringify(result.body)),
        status: result.status,
      }
      samples.push(sample)
      expect(
        result.status,
        JSON.stringify({ screen, status: result.status, error: result.body }),
      ).toBe(200)
      expect(result.headers.get('Cache-Control')).toBe('private, no-store')
      if (screen === 'D01') {
        const home = result.body as DecisionHomeDto
        expect(home.workItems.summary.all).toBe(serviceCount)
        expect(Object.keys(home.caseLinks)).toHaveLength(serviceCount)
      }
      if (screen === 'D02') {
        const workspace = result.body as DecisionWorkspaceDto
        expect(workspace.syntheticDependency).toBe(true)
        expect(workspace.availability).toBe('partial')
        expect(JSON.stringify(workspace)).toContain('365000')
      }
      return sample
    }
    try {
      expect(f.metadata).toMatchObject({
        services: serviceCount,
        months: 12,
        days: 365,
        dailyAggregates: serviceCount * 365,
        actualCustomer: false,
      })
      const before = await counts()
      expect(Number(before.facts)).toBe(serviceCount * 365 * 2)
      for (const screen of screens) {
        f.queryCounter.resetWindow()
        diagnostics.length = 0
        const cold = await measure(screen, 'first_after_seed', 0)
        // 각 요청의 별도 RO snapshots는 생산 권리 경계를 그대로 사용합니다.
        for (let wave = 0; wave < waves; wave++)
          await Promise.all(
            Array.from({ length: concurrency }, (_, index) =>
              measure(screen, 'warm', wave * concurrency + index),
            ),
          )
        const durations = samples
          .filter((sample) => sample.screen === screen && sample.phase === 'warm')
          .map((sample) => sample.milliseconds)
          .sort((a, b) => a - b)
        const counter = f.queryCounter.snapshot(),
          top = f.queryCounter.topSignatures(10)
        expect(counter.total).toBe(counter.retainedTotal + counter.overflowStatementCount)
        expect(counter.retainedSignatureCount).toBeLessThanOrEqual(512)
        expect(counter.retainedPreviewChars).toBeLessThanOrEqual(512 * 1024)
        results.push({
          screen,
          cold: cold.milliseconds,
          warmP95: durations[Math.ceil(durations.length * 0.95) - 1]!,
          warmP50: durations[Math.ceil(durations.length * 0.5) - 1]!,
          samples: durations.length,
          drizzleLoggedStatements: counter.total,
          readonlyHits: diagnostics.reduce((sum, value) => sum + value.hits, 0),
          readonlyMisses: diagnostics.reduce((sum, value) => sum + value.misses, 0),
          topSql: top.entries.map((entry) => ({ signature: entry.preview, count: entry.count })),
          queryCounter: { ...counter, signatures: undefined },
          topSignatures: top,
        })
      }
      expect(await counts()).toEqual(before)
      const home = await f.read('D01'),
        cursor = (home.body as DecisionHomeDto).workItems.nextCursor
      expect(cursor).toBeNull()
      await native.pool.query(
        "update memberships set roles=array['viewer'] where organization_id=$1 and user_id=$2",
        [f.scope.organizationId, USER_ID],
      )
      const deniedHome = await f.read('D01')
      expect(deniedHome.status).toBe(200)
      expect((deniedHome.body as DecisionHomeDto).caseLinks).toEqual({})
      expect(JSON.stringify(deniedHome.body)).not.toContain('365000')
      for (const screen of screens.filter((value) => value !== 'D01'))
        expect((await f.read(screen)).status).toBe(403)
      expect(await counts()).toEqual(before)
      const databaseBytes = Number(
        (await native.pool.query('select pg_database_size(current_database()) as bytes')).rows[0]!
          .bytes,
      )
      const result = {
        mode,
        fixture: f.metadata,
        concurrency,
        warmWaves: waves,
        seedMilliseconds,
        environment,
        databaseBytes,
        cache: 'existing RO snapshot raw SQL cache only; no cross-request projection cache',
        coverage: {
          D01: '50 authorized service work items',
          D02: 'workspace projection with daily fixed TCA; no fixed model/analysis receipt in this fixture',
          D03: 'fixed evaluation + current selection/review',
          D04: 'fixed selection + empty execution/comparison list; does not cover large comparison history',
        },
        firstReadMeaning: 'first product GET after seed; OS/DB seed caches are not flushed',
        queryCounterMeaning:
          'Drizzle logged statements; does not claim raw driver begin/commit counts',
        readOnly: true,
        currentAuthorityDeniedAfterWarm: true,
        results,
        samples,
        fullPerformanceGoalSatisfied: full && results.every((value) => value.warmP95 <= 1000),
        remaining: [
          'D02 stored graph/model status payload',
          'D04 nonempty comparison history',
          'browser/render/network latency',
        ],
      }
      const folder = resolve(
        '.data/enterprise-test-runs',
        process.env.ENTERPRISE_TEST_STORAGE_RUN_ID ?? 'dwi45-unassigned',
        'decision-view-performance',
      )
      await mkdir(folder, { recursive: true })
      await writeFile(
        resolve(folder, `${mode}-result.json`),
        JSON.stringify(result, null, 2) + '\n',
      )
      process.stdout.write(
        JSON.stringify({
          decisionViewPerformance: result,
          resultPath: resolve(folder, `${mode}-result.json`),
        }) + '\n',
      )
      expect(databaseBytes).toBeLessThanOrEqual(512 * 1024 ** 2)
      if (full)
        expect(
          results
            .filter((value) => value.warmP95 > 1000)
            .map((value) => ({ screen: value.screen, actual: value.warmP95, target: 1000 })),
        ).toEqual([])
    } finally {
      readonlyQuerySnapshotDiagnostics.report = undefined
      await f.close()
    }
  },
  1200000,
)
