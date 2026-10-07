import { randomUUID } from 'node:crypto'
import { Pool, type PoolClient } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { migrateNodePostgres, expectedMigrations } from '@/infrastructure/db/migrate'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseOperatingUnitOfWork } from '@/infrastructure/db/enterprise-operating-unit-of-work'
import { computeBusinessServiceRevisionHash } from '@/infrastructure/persistence/business-service-schema'
import { computeOperatingRecordHash } from '@/infrastructure/db/repositories/enterprise-operating-repository'
import { recordOperatingAudit } from '@/application/enterprise/use-cases/enterprise-operations'
import type { OperatingTransactionalPorts } from '@/application/enterprise/ports/operating-unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { BusinessServiceRevision } from '@/domain/enterprise/business-service'
import type {
  OperatingRecord,
  RedeploymentPlanRecord,
} from '@/domain/enterprise/operating-revisions'
import {
  operatingPeriod,
  operatingRecordFixture,
} from '../../../support/enterprise-operations-fixtures'
import { ORG_ID, USER_ID } from '../../../support/platform-db'

// 연결 주소를 받지 않는다. 승인된 임시 localhost DB의 포트만 명시하여 운영 DB 오접속을 막는다.
const configuredPort = process.env.ENTERPRISE_TEST_POSTGRES_PORT
const suite = configuredPort === undefined ? describe.skip : describe
const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
const time = '2026-10-07T00:00:00.000Z'
let pool: Pool

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
function sqlCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const e = error as { code?: string; cause?: unknown }
  return e.code ?? sqlCode(e.cause)
}
const identity = (record: OperatingRecord) => ({
  ...scope,
  id: record.entityId,
  currentRevisionId: null,
  generation: 0,
  createdAt: time,
  updatedAt: time,
  createdBy: USER_ID,
  archivedAt: null,
  kind: record.kind,
  serviceId: record.serviceId,
})
const context: RequestContext = {
  actor: {
    kind: 'user',
    userId: USER_ID,
    verifiedEmail: 'synthetic@example.test',
    memberships: [{ organizationId: ORG_ID, roles: ['admin'] }],
    platformRoles: [],
  },
  requestId: 'local-postgres-concurrency',
  now: new Date(time),
}
async function audit(tx: OperatingTransactionalPorts, record: OperatingRecord) {
  await recordOperatingAudit(
    context,
    {
      ...scope,
      kind: record.kind,
      serviceId: record.serviceId,
      targetId: record.entityId,
      beforeRevisionId: record.parentRevisionId,
      afterRevisionId: record.id,
      generation: record.revisionNo,
      eventId: null,
      stage: null,
    },
    tx,
  )
}
function uow(client: PoolClient) {
  return new DrizzleEnterpriseOperatingUnitOfWork(drizzle({ client }), () => time)
}
async function seed() {
  const common = new DrizzleEnterpriseUnitOfWork(drizzle({ client: pool }))
  const input: BusinessServiceRevision = {
    ...scope,
    id: randomUUID(),
    entityId: randomUUID(),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: time,
    createdBy: USER_ID,
    name: '합성 PostgreSQL 업무',
    purpose: '두 연결 경쟁 검증',
    ownerRole: 'operator',
    organizationalUnitId: null,
    consumerScope: '합성 문의',
    lifecycleState: 'proposed',
    effectivePeriod: operatingPeriod,
    outcomeDefinitionRevisionIds: [],
    operatingModelRevisionId: null,
    requirementRevisionId: null,
  }
  const service = { ...input, payloadHash: computeBusinessServiceRevisionHash(input) }
  await common.writeSnapshot(async (tx) => {
    await tx.services.insert({
      ...scope,
      id: service.entityId,
      currentRevisionId: null,
      generation: 0,
      createdAt: time,
      updatedAt: time,
      createdBy: USER_ID,
      archivedAt: null,
    })
    expect(
      await tx.services.saveRevision(scope, {
        serviceId: service.entityId,
        revision: service,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
    ).toBe(true)
  })
  const base = operatingRecordFixture()
  const modelInput = {
    ...base,
    serviceId: service.entityId,
    serviceRevisionId: service.id,
    model: {
      ...base.model,
      capacities: base.model.capacities.map((c) => ({
        ...c,
        capacitySourceId: `synthetic-${service.entityId}`,
      })),
    },
  }
  const model = { ...modelInput, payloadHash: computeOperatingRecordHash(modelInput) }
  const unit = new DrizzleEnterpriseOperatingUnitOfWork(drizzle({ client: pool }), () => time)
  await unit.writeSnapshot(async (tx) => {
    await tx.operations.insert(identity(model))
    expect(
      await tx.operations.saveRevision(scope, {
        revision: model,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
    ).toBe(true)
    await audit(tx, model)
  })
  return { service, model }
}
async function waitForLock(pid: number) {
  const end = Date.now() + 5000
  while (Date.now() < end) {
    const r = await pool.query<{ waiting: boolean }>(
      "select wait_event_type='Lock' as waiting from pg_stat_activity where pid=$1",
      [pid],
    )
    if (r.rows[0]?.waiting) return
    await new Promise((done) => setTimeout(done, 20))
  }
  throw new Error('두 번째 실제 PostgreSQL 연결의 lock 대기가 확인되지 않았습니다.')
}

suite('실제 PostgreSQL 두 연결의 운영 저장 경쟁', () => {
  beforeAll(async () => {
    const port = Number(configuredPort)
    if (!Number.isSafeInteger(port) || port < 1024 || port > 65535)
      throw new Error('검증용 localhost 포트가 필요합니다.')
    pool = new Pool({
      host: '127.0.0.1',
      port,
      user: 'postgres',
      database: 'acdb_integration',
      max: 5,
      application_name: 'enterprise-local-concurrency',
      connectionTimeoutMillis: 5000,
      statement_timeout: 10000,
      idle_in_transaction_session_timeout: 15000,
    })
    await migrateNodePostgres(drizzle({ client: pool }))
    const applied = await pool.query<{ hash: string; created_at: string }>(
      'select hash,created_at from drizzle.__drizzle_migrations order by created_at',
    )
    expect(applied.rows.map((r) => ({ hash: r.hash, when: Number(r.created_at) }))).toEqual(
      expectedMigrations().map((r) => ({ hash: r.hash, when: r.when })),
    )
    await pool.query(
      "insert into users(id,clerk_user_id,email,display_name) values($1,'local-postgres-synthetic','synthetic@example.test','합성 관리자')",
      [USER_ID],
    )
    await pool.query(
      "insert into organizations(id,name,kind,created_by) values($1,'합성 경쟁 검증','team',$2)",
      [ORG_ID, USER_ID],
    )
    await pool.query(
      "insert into memberships(organization_id,user_id,roles,status) values($1,$2,array['admin']::text[],'active')",
      [ORG_ID, USER_ID],
    )
  })
  afterAll(async () => {
    await pool?.end()
  })

  it('같은 head의 두 개정은 하나만 commit하고 오래된 snapshot은40001, 새 transaction은CAS false다', async () => {
    const f = await seed(),
      a = await pool.connect(),
      b = await pool.connect()
    const bReady = deferred(),
      aSaved = deferred(),
      commitA = deferred()
    const revision = (name: string) => {
      const value = {
        ...f.model,
        id: randomUUID(),
        revisionNo: 2,
        parentRevisionId: f.model.id,
        name,
      }
      return { ...value, payloadHash: computeOperatingRecordHash(value) }
    }
    const one = revision('첫 수정'),
      two = revision('낡은 수정')
    try {
      const pid = (await b.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0]!.pid
      const writeA = uow(a).writeSnapshot(async (tx) => {
        await tx.operations.getById(scope, f.model.entityId)
        await bReady.promise
        expect(
          await tx.operations.saveRevision(scope, {
            revision: one,
            expectedRevisionId: f.model.id,
            expectedGeneration: 1,
          }),
        ).toBe(true)
        await audit(tx, one)
        aSaved.resolve()
        await commitA.promise
      })
      const writeB = uow(b).writeSnapshot(async (tx) => {
        expect((await tx.operations.getById(scope, f.model.entityId))?.generation).toBe(1)
        bReady.resolve()
        await aSaved.promise
        return tx.operations.saveRevision(scope, {
          revision: two,
          expectedRevisionId: f.model.id,
          expectedGeneration: 1,
        })
      })
      const settled = Promise.allSettled([writeA, writeB])
      await aSaved.promise
      await waitForLock(pid)
      commitA.resolve()
      const results = await settled
      expect(results[0].status).toBe('fulfilled')
      expect(results[1].status).toBe('rejected')
      expect(sqlCode((results[1] as PromiseRejectedResult).reason)).toBe('40001')
      expect(
        await uow(b).writeSnapshot((tx) =>
          tx.operations.saveRevision(scope, {
            revision: two,
            expectedRevisionId: f.model.id,
            expectedGeneration: 1,
          }),
        ),
      ).toBe(false)
      const rows = await pool.query(
        'select id from enterprise_operating_revisions where entity_id=$1',
        [f.model.entityId],
      )
      expect(rows.rows).toHaveLength(2)
      expect(
        (await pool.query('select id from audit_events where target_id=$1', [f.model.entityId]))
          .rows,
      ).toHaveLength(2)
      expect(
        await uow(b).readSnapshot((tx) => tx.operations.getRevision(scope, f.model.id)),
      ).toEqual(f.model)
    } finally {
      commitA.resolve()
      bReady.resolve()
      aSaved.resolve()
      a.release()
      b.release()
    }
  })

  it('서로 다른 계획이같은5200분을4000분씩예약하면경쟁저장은40001, 재시도는용량초과로취소된다', async () => {
    const f = await seed(),
      a = await pool.connect(),
      b = await pool.connect()
    const bReady = deferred(),
      aSaved = deferred(),
      commitA = deferred()
    const plan = (): RedeploymentPlanRecord => {
      const eventId = randomUUID(),
        capacitySourceId = f.model.model.capacities[0]!.capacitySourceId
      const value: RedeploymentPlanRecord = {
        ...scope,
        id: randomUUID(),
        entityId: randomUUID(),
        revisionNo: 1,
        parentRevisionId: null,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdAt: time,
        createdBy: USER_ID,
        kind: 'redeployment_plan',
        serviceId: f.service.entityId,
        serviceRevisionId: f.service.id,
        name: '합성4000분예약',
        evidenceRefs: [],
        operatingRevisionId: f.model.id,
        plan: {
          scope,
          period: operatingPeriod,
          sources: [
            {
              capacitySourceId,
              roleId: 'operator',
              availableMinutes: '4000',
              evidenceState: 'planned',
            },
          ],
          events: [
            {
              id: eventId,
              capacitySourceId,
              targetServiceId: f.service.entityId,
              roleId: 'operator',
              minutes: '4000',
              stage: 'planned',
              previousEventId: null,
              evidenceRevisionId: null,
            },
          ],
        },
        eventBindings: [
          {
            eventId,
            targetServiceRevisionId: f.service.id,
            evidenceRef: null,
            execution: null,
            laborDatasetRevisionId: null,
            claimBasis: 'planned',
          },
        ],
      }
      return { ...value, payloadHash: computeOperatingRecordHash(value) }
    }
    const one = plan(),
      two = plan()
    const save = async (tx: OperatingTransactionalPorts, value: RedeploymentPlanRecord) => {
      await tx.operations.insert(identity(value))
      expect(
        await tx.operations.saveRevision(scope, {
          revision: value,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
      await audit(tx, value)
    }
    try {
      const pid = (await b.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0]!.pid
      const writeA = uow(a).writeSnapshot(async (tx) => {
        await tx.operations.getById(scope, f.model.entityId)
        await bReady.promise
        await save(tx, one)
        aSaved.resolve()
        await commitA.promise
      })
      const writeB = uow(b).writeSnapshot(async (tx) => {
        await tx.operations.getById(scope, f.model.entityId)
        bReady.resolve()
        await aSaved.promise
        await save(tx, two)
      })
      const settled = Promise.allSettled([writeA, writeB])
      await aSaved.promise
      await waitForLock(pid)
      commitA.resolve()
      const results = await settled
      expect(results[0].status).toBe('fulfilled')
      expect(results[1].status).toBe('rejected')
      expect(sqlCode((results[1] as PromiseRejectedResult).reason)).toBe('40001')
      await expect(uow(b).writeSnapshot((tx) => save(tx, two))).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
      })
      for (const table of ['enterprise_operating_records', 'enterprise_operating_revisions']) {
        const key = table.endsWith('records') ? 'id' : 'entity_id'
        expect(
          (await pool.query(`select id from ${table} where ${key}=$1`, [two.entityId])).rows,
        ).toHaveLength(0)
      }
      expect(
        (
          await pool.query('select id from enterprise_redeployment_events where plan_id=$1', [
            two.entityId,
          ])
        ).rows,
      ).toHaveLength(0)
      expect(
        (await pool.query('select id from audit_events where target_id=$1', [two.entityId])).rows,
      ).toHaveLength(0)
      expect(await uow(b).readSnapshot((tx) => tx.operations.getRevision(scope, one.id))).toEqual(
        one,
      )
    } finally {
      commitA.resolve()
      bReady.resolve()
      aSaved.resolve()
      a.release()
      b.release()
    }
  })
})
