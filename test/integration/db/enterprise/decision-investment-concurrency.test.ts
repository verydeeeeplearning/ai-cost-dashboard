import { randomUUID } from 'node:crypto'
import { drizzle } from 'drizzle-orm/node-postgres'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createDecisionWorkflowPostgres,
  postgresBarrier,
  waitForPostgresLock,
} from '../../../support/decision-workflow-postgres'
import { createProviderToAuthorizationFixture } from '../../../support/provider-to-authorization'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import { callRoute } from '../../../support/http'
const owned = vi.hoisted(() => ({
  databases: [] as Awaited<ReturnType<typeof createDecisionWorkflowPostgres>>[],
}))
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
  '투자 예산의 실제 PostgreSQL 경합',
  () => {
    it('서로 다른 배정이 같은 승인 잔액을 동시에 예약해도 양수 한도를 넘지 않습니다', async () => {
      const fixture = await createProviderToAuthorizationFixture(),
        native = owned.databases.at(-1)!
      const selected = await fixture.post(fixture.routes.portfolioDecide, 'decisions', {
        ...fixture.fixed,
        reason: '합성 선택',
        expectedCurrentDecisionId: null,
      })
      expect(selected.status, JSON.stringify(selected.body)).toBe(201)
      const approved = await fixture.post(fixture.routes.portfolioAuthorize, 'authorizations', {
        ...fixture.fixed,
        decisionRecordId: (selected.body as { id: string }).id,
        expectedCurrentAuthorizationId: null,
        limit: { amount: '1000000000', currency: 'USD' },
        budgetBasis: 'period_cost',
        reason: '합성 경합 한도',
        conditions: ['실제 계약·지급이 아닙니다.'],
      })
      expect(approved.status, JSON.stringify(approved.body)).toBe(201)
      const authorizationId = (approved.body as { id: string }).id
      const identity = async () =>
        (
          await native.pool.query('select * from enterprise_portfolios where id=$1', [
            fixture.view.identity.id,
          ])
        ).rows[0]
      const fixedRows = async () =>
        (
          await native.pool.query(
            'select id,payload_hash from enterprise_portfolio_revisions where entity_id=$1 order by id',
            [fixture.view.identity.id],
          )
        ).rows
      const beforeIdentity = await identity(),
        beforeFixedRows = await fixedRows()
      const a = await native.pool.connect(),
        b = await native.pool.connect(),
        saved = postgresBarrier(),
        release = postgresBarrier()
      const dbA = drizzle({ client: a }),
        dbB = drizzle({ client: b })
      const unitA = new DrizzleEnterpriseUnitOfWork(dbA),
        unitB = new DrizzleEnterpriseUnitOfWork(dbB)
      let attemptsB = 0
      const originalB = unitB.writeSnapshot.bind(unitB)
      unitB.writeSnapshot = (work) =>
        originalB((tx) => {
          attemptsB++
          return work(tx)
        })
      const waitingUnit: typeof unitA = Object.create(unitA)
      waitingUnit.writeSnapshot = (work) =>
        unitA.writeSnapshot((tx) =>
          work({
            ...tx,
            audit: {
              ...tx.audit,
              append: async (...args) => {
                await tx.audit.append(...args)
                saved.resolve()
                await release.promise
              },
            },
          }),
        )
      const routes = (db: typeof dbA, unitOfWork: typeof unitA) =>
        createEnterpriseInvestmentRoutes({
          ...fixture.f.dependencies,
          requestNow: () => new Date(fixture.f.time),
          unitOfWork,
          idempotency: {
            ...fixture.f.dependencies.idempotency,
            unitOfWork,
            store: new DrizzleIdempotencyStore(db),
          },
        })
      const routesA = routes(dbA, waitingUnit),
        routesB = routes(dbB, unitB)
      const reserve = (
        handler: typeof routesA.portfolioBudget,
        allocationId: string,
        key: string,
      ) =>
        callRoute(
          handler,
          fixture.f.request(
            `/api/organizations/${fixture.f.scope.organizationId}/enterprise/portfolios/${fixture.view.identity.id}/budget-links`,
            'POST',
            {
              dataMode: 'demo',
              command: 'reserve',
              expectedAuthorizationId: authorizationId,
              allocationId,
              expectedCurrentLinkId: null,
              amount: { amount: '1000000000', currency: 'USD' },
            },
            key,
          ),
          fixture.params,
        )
      let first: ReturnType<typeof reserve> | undefined,
        second: ReturnType<typeof reserve> | undefined
      try {
        const pidA = (await a.query<{ pid: number }>('select pg_backend_pid() pid')).rows[0]!.pid,
          pidB = (await b.query<{ pid: number }>('select pg_backend_pid() pid')).rows[0]!.pid
        expect(pidA).not.toBe(pidB)
        const allocationA = randomUUID(),
          keyA = randomUUID()
        first = reserve(routesA.portfolioBudget, allocationA, keyA)
        await Promise.race([
          saved.promise,
          first.then((response) => {
            throw new Error(
              `예약 감사 barrier가 실행되지 않았습니다: ${response.status} ${JSON.stringify(response.body)}`,
            )
          }),
        ])
        second = reserve(routesB.portfolioBudget, randomUUID(), randomUUID())
        await waitForPostgresLock(native.pool, pidB)
        release.resolve()
        const responses = await Promise.all([first, second])
        const used = await native.pool.query<{ used: string; links: number }>(
          "select coalesce(sum(amount::numeric),0)::text used,count(*)::int links from enterprise_budget_links where authorization_id=$1 and status='reserved'",
          [authorizationId],
        )
        console.info('DWI44 실제 예약 경합', {
          databaseName: native.databaseName,
          pidA,
          pidB,
          statuses: responses.map((response) => response.status),
          ...used.rows[0],
        })
        expect(responses.filter((response) => response.status === 201)).toHaveLength(1)
        expect(responses[1]).toMatchObject({ status: 422, body: { code: 'VALIDATION_FAILED' } })
        expect(attemptsB).toBeGreaterThan(1)
        expect(used.rows[0]).toEqual({ used: '1000000000', links: 1 })
        const counts = async () =>
          (
            await native.pool.query(
              'select (select count(*)::int from enterprise_budget_links) links,(select count(*)::int from enterprise_budget_allocations) allocations,(select count(*)::int from audit_events) audits',
            )
          ).rows[0]
        const replayBody = {
          command: 'reserve',
          expectedAuthorizationId: authorizationId,
          allocationId: allocationA,
          expectedCurrentLinkId: null,
          amount: { amount: '1000000000', currency: 'USD' },
        }
        const beforeReplay = await counts()
        const replays = await Promise.all([
          fixture.post(fixture.routes.portfolioBudget, 'budget-links', replayBody, keyA),
          fixture.post(fixture.routes.portfolioBudget, 'budget-links', replayBody, keyA),
        ])
        expect(replays.map((response) => response.status)).toEqual([201, 201])
        expect(replays[0]!.body).toEqual(responses[0]!.body)
        expect(replays[1]!.body).toEqual(responses[0]!.body)
        expect(await counts()).toEqual(beforeReplay)
        const link = (responses[0]!.body as { link: { id: string } }).link
        expect(
          await fixture.post(fixture.routes.portfolioBudget, 'budget-links', {
            command: 'release',
            expectedAuthorizationId: authorizationId,
            allocationId: allocationA,
            expectedCurrentLinkId: link.id,
          }),
        ).toMatchObject({ status: 201 })
        const snapshot = await counts()
        const original = fixture.f.dependencies.unitOfWork.writeSnapshot.bind(
          fixture.f.dependencies.unitOfWork,
        )
        const fault = vi
          .spyOn(fixture.f.dependencies.unitOfWork, 'writeSnapshot')
          .mockImplementation((work) =>
            original((tx) =>
              work({
                ...tx,
                audit: {
                  ...tx.audit,
                  append: async () => {
                    throw new Error('합성 감사 rollback 시험')
                  },
                },
              }),
            ),
          )
        const failedBody = { ...replayBody, allocationId: randomUUID() },
          failedKey = randomUUID()
        try {
          expect(
            await fixture.post(
              fixture.routes.portfolioBudget,
              'budget-links',
              failedBody,
              failedKey,
            ),
          ).toMatchObject({ status: 500 })
          expect(await counts()).toEqual(snapshot)
        } finally {
          fault.mockRestore()
        }
        const retried = await fixture.post(
          fixture.routes.portfolioBudget,
          'budget-links',
          failedBody,
          failedKey,
        )
        expect(retried.status, JSON.stringify(retried.body)).toBe(201)
        const beforeRevocation = await counts()
        await fixture.f.role('editor')
        expect(
          await fixture.post(fixture.routes.portfolioBudget, 'budget-links', failedBody, failedKey),
        ).toMatchObject({ status: 403 })
        expect(await counts()).toEqual(beforeRevocation)
        expect(await identity()).toEqual(beforeIdentity)
        expect(await fixedRows()).toEqual(beforeFixedRows)
      } finally {
        release.resolve()
        await Promise.allSettled([first, second].filter((value) => value !== undefined))
        a.release()
        b.release()
      }
    }, 180_000)
  },
)
