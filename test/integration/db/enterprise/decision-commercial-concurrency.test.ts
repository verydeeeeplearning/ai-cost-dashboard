import { randomUUID } from 'node:crypto'
import { drizzle } from 'drizzle-orm/node-postgres'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createDecisionWorkflowPostgres,
  postgresBarrier,
  waitForPostgresLock,
} from '../../../support/decision-workflow-postgres'
import { createDecisionCommercialFixture } from '../../../support/decision-commercial-plan'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { createDecisionCommercialRoutes } from '@/infrastructure/http/routes/enterprise-decision-commercial-api'
import { Observations } from '@/application/enterprise/use-cases/observations'
import { callRoute } from '../../../support/http'

const owned = vi.hoisted(() => ({
  databases: [] as Awaited<ReturnType<typeof createDecisionWorkflowPostgres>>[],
}))
// 정상 fixture 명령을 실제 PostgreSQL에 실행하며 PGlite나 운영 연결 주소를 사용하지 않습니다.
vi.mock('../../../support/db', () => ({
  createTestDatabase: async (onQuery?: (query: string) => void) => {
    const database = await createDecisionWorkflowPostgres(onQuery)
    owned.databases.push(database)
    return database
  },
}))
afterEach(async () => {
  for (const database of owned.databases.splice(0)) await database.close()
})
describe.skipIf(!process.env.ENTERPRISE_TEST_POSTGRES_PORT)(
  '상품 변경과 합성 매출의 실제 PostgreSQL 경합',
  () => {
    it('상품 수정 commit 전에 시작한 feed는 잠금 뒤 오래된 고정을 거부하고 매출을 남기지 않습니다', async () => {
      const fixture = await createDecisionCommercialFixture(),
        native = owned.databases.at(-1)!
      const counts = async () =>
        (
          await native.pool.query(
            "select (select count(*)::int from observation_revisions where record_kind='revenue_dataset') revenue,(select count(*)::int from audit_events) audits",
          )
        ).rows[0]
      const before = await counts(),
        pin = fixture.plan
      const a = await native.pool.connect(),
        b = await native.pool.connect(),
        saved = postgresBarrier(),
        release = postgresBarrier()
      const dbA = drizzle({ client: a }),
        dbB = drizzle({ client: b })
      const unitA = new DrizzleEnterpriseObservationUnitOfWork(dbA),
        unitB = new DrizzleEnterpriseObservationUnitOfWork(dbB)
      const dependenciesA = {
        ...fixture.deps,
        unitOfWork: unitA,
        recordObservationAudit: async (
          ...args: Parameters<typeof fixture.deps.recordObservationAudit>
        ) => {
          await fixture.deps.recordObservationAudit(...args)
          if (args[2].recordKind === 'commercial_plan') {
            saved.resolve()
            await release.promise
          }
        },
      }
      const logs: string[] = []
      const routesB = createDecisionCommercialRoutes({
        ...fixture.deps,
        log: (line: string) => logs.push(line),
        unitOfWork: unitB,
        idempotency: {
          ...fixture.deps.idempotency,
          unitOfWork: unitB,
          store: new DrizzleIdempotencyStore(dbB),
        },
      })
      const key = randomUUID(),
        refresh = () =>
          callRoute(
            routesB.refresh,
            fixture.f.request(
              fixture.path + '/synthetic-revenue',
              'POST',
              {
                dataMode: 'demo',
                feedKey: 'standard',
                expectedRevisionId: null,
                expectedGeneration: 0,
              },
              key,
            ),
            fixture.params,
          )
      let writing: Promise<unknown> | undefined, feeding: ReturnType<typeof callRoute> | undefined
      try {
        const pidA = (await a.query<{ pid: number }>('select pg_backend_pid() pid')).rows[0]!.pid,
          pidB = (await b.query<{ pid: number }>('select pg_backend_pid() pid')).rows[0]!.pid
        expect(pidA).not.toBe(pidB)
        writing = new Observations(dependenciesA).revise(fixture.f.context, {
          scope: fixture.f.scope,
          entityId: pin.entityId,
          expectedRevisionId: pin.id,
          expectedGeneration: pin.revisionNo,
          fields: {
            recordKind: 'commercial_plan',
            serviceId: pin.serviceId,
            segmentRevisionId: pin.segmentRevisionId,
            definitionRevisionId: pin.definitionRevisionId,
            syntheticDependency: true,
            fields: { ...pin.fields, price: '0.75' },
          },
        })
        await Promise.race([
          saved.promise,
          writing.then(() => {
            throw new Error('잠금 barrier가 실행되지 않았습니다.')
          }),
        ])
        feeding = refresh()
        await waitForPostgresLock(native.pool, pidB)
        release.resolve()
        await writing
        const rejected = await feeding
        expect(rejected).toMatchObject({
          status: 503,
          body: { code: 'STORAGE_UNAVAILABLE', retryable: true },
        })
        expect(logs.map((line) => JSON.parse(line))).toEqual(
          expect.arrayContaining([expect.objectContaining({ dbCode: '40001' })]),
        )
        expect(await refresh()).toMatchObject({ status: 409, body: { code: 'STALE_REVISION' } })
        const after = await counts()
        expect(after.revenue).toBe(before.revenue)
        expect(after.audits).toBe(before.audits + 1)
        const historical = await fixture.read()
        expect(historical.status).toBe(200)
        expect(historical.body).toMatchObject({
          plan: {
            revision: { id: pin.id, payloadHash: pin.payloadHash, fields: { price: '0.6' } },
          },
          feed: { allowed: false, reasonCode: 'STALE_REVISION' },
        })
      } finally {
        release.resolve()
        await Promise.allSettled([writing, feeding])
        a.release()
        b.release()
      }
    })
  },
)
