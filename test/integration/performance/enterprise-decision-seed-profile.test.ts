import { afterEach, expect, it, vi } from 'vitest'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { randomUUID } from 'node:crypto'
import { createDecisionWorkflowPostgres } from '../../support/decision-workflow-postgres'
import { createDecisionViewsLoadFixture } from '../../support/decision-views-load'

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
  for (const database of owned.databases.splice(0)) await database.close()
})
const enabled =
  process.env.ENTERPRISE_DECISION_SEED_PROFILE === '1' &&
  !!process.env.ENTERPRISE_TEST_POSTGRES_PORT

it.skipIf(!enabled)(
  '합성 1업무·365일의 정상 준비 시간을 조회 p95와 분리해 계측합니다',
  async () => {
    const stages: Parameters<
      NonNullable<Parameters<typeof createDecisionViewsLoadFixture>[1]>
    >[0][] = []
    const begin = performance.now()
    const fixture = await createDecisionViewsLoadFixture(1, (stage) => {
      stages.push(stage)
      process.stdout.write(JSON.stringify({ seedStage: stage }) + '\n')
    })
    try {
      const seedMilliseconds = performance.now() - begin
      expect(fixture.metadata.services).toBe(1)
      expect(fixture.metadata.sourceFacts).toBe(730)
      expect(fixture.metadata.dailyAggregates).toBe(365)
      expect(fixture.selected).toHaveLength(1)
      const native = owned.databases.at(-1)!
      const count = await native.pool.query(
        'select count(*)::int count from enterprise_fact_records',
      )
      expect(count.rows[0].count).toBe(730)
      const querySnapshot = fixture.queryCounter.snapshot()
      expect(querySnapshot.total).toBe(
        querySnapshot.retainedTotal + querySnapshot.overflowStatementCount,
      )
      expect(querySnapshot.retainedSignatureCount).toBeLessThanOrEqual(512)
      expect(querySnapshot.retainedPreviewChars).toBeLessThanOrEqual(512 * 1024)
      expect(querySnapshot.total).toBeGreaterThan(0)
      const top = fixture.queryCounter.topSignatures(20)
      const result = {
        postgresDatabase: native.databaseName,
        actualCustomer: false,
        businessCount: 1,
        days: 365,
        sourceFacts: 730,
        seedMilliseconds,
        totalExecutedSqlCount: querySnapshot.total,
        queryMeasurement: querySnapshot.measurement,
        queryCounter: { ...querySnapshot, signatures: undefined },
        stages,
        topSqlSignatures: top.entries.map((entry) => ({
          sql: entry.preview,
          count: entry.count,
          digest: entry.digest,
          previewTruncated: entry.previewTruncated,
        })),
        topSqlSignaturesIncomplete: top.incomplete,
        readP95Measured: false,
        full50BusinessGoalSatisfied: false,
        benchmarkKind: 'normal product command fixture preparation only; no view GET performed',
      }
      const directory = resolve(
        '.data/enterprise-test-runs',
        process.env.ENTERPRISE_TEST_STORAGE_RUN_ID ?? `dwi45-seed-${randomUUID()}`,
        'decision-view-performance',
      )
      await mkdir(directory, { recursive: true })
      await writeFile(
        resolve(directory, 'seed-one-service-result.json'),
        JSON.stringify(result, null, 2) + '\n',
      )
      process.stdout.write(JSON.stringify({ seedProfile: result }) + '\n')
    } finally {
      await fixture.close()
    }
  },
  300000,
)
