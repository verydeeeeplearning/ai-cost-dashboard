import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { Pool, type PoolClient } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { migrateNodePostgres } from '@/infrastructure/db/migrate'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { computeBusinessServiceRevisionHash } from '@/infrastructure/persistence/business-service-schema'
import { classifyDatabaseError } from '@/infrastructure/db/errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseTransactionalPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { BusinessServiceRevision } from '@/domain/enterprise/business-service'
import type { RequestContext } from '@/application/platform/request-context'
import { ORG_ID, USER_ID } from '../../../support/platform-db'

// 새로 만든 localhost:5593/acdb_common_retry만 허용한다. 운영 URL을 읽지 않는다.
const port = process.env.ENTERPRISE_COMMON_RETRY_TEST_PORT
const suite = port === undefined ? describe.skip : describe
const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
const time = '2026-10-08T00:00:00.000Z'
const findings: unknown[] = []
let pool: Pool
let client: PoolClient
let context: RequestContext
let createdIds: string[]
let initialName: string

async function stored(tx: EnterpriseTransactionalPorts) {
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
    name: '공통 트랜잭션 재시도 합성 자료',
    purpose: 'rollback과 새 snapshot의 현재 접근 검사',
    ownerRole: 'operator',
    organizationalUnitId: null,
    consumerScope: '합성 검증',
    lifecycleState: 'proposed',
    effectivePeriod: {
      start: '2026-10-01T00:00:00Z',
      end: '2026-11-01T00:00:00Z',
      timeZone: 'UTC',
    },
    outcomeDefinitionRevisionIds: [],
    operatingModelRevisionId: null,
    requirementRevisionId: null,
  }
  const revision = { ...input, payloadHash: computeBusinessServiceRevisionHash(input) }
  createdIds.push(input.entityId)
  await tx.services.insert({
    ...scope,
    id: input.entityId,
    currentRevisionId: null,
    generation: 0,
    createdAt: time,
    updatedAt: time,
    createdBy: USER_ID,
    archivedAt: null,
  })
  expect(
    await tx.services.saveRevision(scope, {
      serviceId: input.entityId,
      revision,
      expectedRevisionId: null,
      expectedGeneration: 0,
    }),
  ).toBe(true)
  await client.query('update organizations set name=$1 where id=$2', [
    '합성 변경 ' + input.entityId,
    ORG_ID,
  ])
  await recordAuditEvent(
    context,
    { organizationId: ORG_ID, action: 'organization.renamed', targetId: ORG_ID, details: {} },
    tx.audit,
  )
  return revision
}
async function counts() {
  const services = await pool.query('select id from business_services where id=any($1::uuid[])', [
    createdIds,
  ])
  const revisions = await pool.query(
    'select id from business_service_revisions where service_id=any($1::uuid[])',
    [createdIds],
  )
  const audits = await pool.query('select id from audit_events where request_id=$1', [
    context.requestId,
  ])
  const name = (
    await pool.query<{ name: string }>('select name from organizations where id=$1', [ORG_ID])
  ).rows[0]!.name
  return {
    services: services.rowCount,
    revisions: revisions.rowCount,
    audits: audits.rowCount,
    name,
  }
}
function fail(code: '40001' | '40P01' | '23514') {
  // fault injection의 SQLSTATE는 실제 PG driver가 생성한다. native 경쟁 사례는 별도 시험이다.
  return client.query(
    `do $$ begin raise exception using errcode='${code}', message='synthetic retry fault'; end $$`,
  )
}
suite('공통 production UoW의 PostgreSQL 전체 callback 재시도', () => {
  beforeAll(async () => {
    if (port !== '5593') throw new Error('전용 포트5593만 허용한다.')
    pool = new Pool({
      host: '127.0.0.1',
      port: 5593,
      database: 'acdb_common_retry',
      user: 'postgres',
      max: 4,
    })
    expect((await pool.query('select current_database() as name')).rows).toEqual([
      { name: 'acdb_common_retry' },
    ])
    await migrateNodePostgres(drizzle({ client: pool }))
    await pool.query(
      "insert into users(id,clerk_user_id,email,display_name) values($1,'common-retry-fixture','synthetic@example.test','합성 사용자') on conflict(id) do nothing",
      [USER_ID],
    )
    await pool.query(
      "insert into organizations(id,name,kind,created_by) values($1,'합성 초기 조직','team',$2) on conflict(id) do nothing",
      [ORG_ID, USER_ID],
    )
    await pool.query(
      "insert into memberships(organization_id,user_id,roles,status) values($1,$2,array['admin']::text[],'active') on conflict(organization_id,user_id) do nothing",
      [ORG_ID, USER_ID],
    )
    client = await pool.connect()
  }, 180000)
  beforeEach(async () => {
    createdIds = []
    initialName = '재시도 시험 전 ' + randomUUID()
    await pool.query('update organizations set name=$1 where id=$2', [initialName, ORG_ID])
    await pool.query(
      "update memberships set status='active',removed_at=null where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    context = {
      actor: {
        kind: 'user',
        userId: USER_ID,
        verifiedEmail: null,
        memberships: [{ organizationId: ORG_ID, roles: ['admin'] }],
        platformRoles: [],
      },
      requestId: 'common-retry-' + randomUUID(),
      now: new Date(time),
    }
  })
  afterAll(async () => {
    client?.release()
    await pool?.end()
    if (port !== undefined) {
      const directory = '.data/common-transaction-retry'
      await mkdir(directory, { recursive: true })
      await writeFile(
        directory + '/findings.json',
        JSON.stringify(
          {
            transport: 'actual native PostgreSQL / production DrizzleEnterpriseUnitOfWork',
            mode: 'demo synthetic; no live customer',
            findings,
          },
          null,
          2,
        ) + '\n',
      )
    }
  })
  it.each(['40001', '40P01'] as const)(
    '%s 후 전체 작업은 새 transaction에서 1회만 저장된다',
    async (code) => {
      let attempts = 0
      const uow = new DrizzleEnterpriseUnitOfWork(drizzle({ client }))
      const value = await uow.run(async (tx) => {
        attempts++
        const revision = await stored(tx)
        if (attempts === 1) await fail(code)
        return revision
      })
      expect(attempts).toBe(2)
      expect(await counts()).toMatchObject({ services: 1, revisions: 1, audits: 1 })
      expect(await uow.readSnapshot((tx) => tx.services.getRevision(scope, value.id))).toEqual(
        value,
      )
      findings.push({
        scenario: 'injected ' + code,
        attempts,
        counts: await counts(),
        realConflict: false,
      })
    },
  )
  it('40001이 계속되면 3회 뒤 종료하고 업무·감사·head는 모두 rollback한다', async () => {
    let attempts = 0
    const uow = new DrizzleEnterpriseUnitOfWork(drizzle({ client }))
    let thrown: unknown
    try {
      await uow.writeSnapshot(async (tx) => {
        attempts++
        await stored(tx)
        await fail('40001')
      })
    } catch (error) {
      thrown = error
    }
    expect(classifyDatabaseError(thrown)).toEqual({ kind: 'retryable_conflict', code: '40001' })
    expect(attempts).toBe(3)
    expect(await counts()).toEqual({ services: 0, revisions: 0, audits: 0, name: initialName })
    findings.push({ scenario: 'retry exhaustion', attempts, counts: await counts() })
  })
  it.each(['integrity', 'business', 'application_code'] as const)(
    '%s 실패는 재시도하지 않는다',
    async (kind) => {
      let attempts = 0
      const uow = new DrizzleEnterpriseUnitOfWork(drizzle({ client }))
      await expect(
        uow.run(async (tx) => {
          attempts++
          await stored(tx)
          if (kind === 'integrity') await fail('23514')
          if (kind === 'business') throw new PlatformError('REVISION_CONFLICT')
          throw Object.assign(new Error('application failure'), { code: '40001' })
        }),
      ).rejects.toThrow()
      expect(attempts).toBe(1)
      expect(await counts()).toEqual({ services: 0, revisions: 0, audits: 0, name: initialName })
    },
  )
  it('read-only snapshot도 지원 SQLSTATE에 한하여 새 snapshot으로 재시도한다', async () => {
    let attempts = 0
    const value = await new DrizzleEnterpriseUnitOfWork(drizzle({ client })).readSnapshot(
      async (tx) => {
        attempts++
        if (attempts === 1) await fail('40001')
        return tx.services.list(scope, { limit: 10 })
      },
    )
    expect(attempts).toBe(2)
    expect(Array.isArray(value)).toBe(true)
  })
  it('독립 PID의 멤버십 회수 뒤 실제40001을 재시도하면 현재404가 되고 미커밋 업무를 남기지 않는다', async () => {
    const other = await pool.connect()
    const pids = [
      (await client.query('select pg_backend_pid() as pid')).rows[0]!.pid,
      (await other.query('select pg_backend_pid() as pid')).rows[0]!.pid,
    ]
    expect(pids[0]).not.toBe(pids[1])
    let attempts = 0
    let revoked = false
    const errors: unknown[] = []
    const uow = new DrizzleEnterpriseUnitOfWork(drizzle({ client }))
    try {
      await expect(
        uow.run(async (tx) => {
          attempts++
          const request = {
            actor: context.actor,
            organizationId: ORG_ID,
            action: 'enterprise.read' as const,
          }
          await tx.currentAccess.requireReadAccess(request)
          await stored(tx)
          if (!revoked) {
            await other.query(
              "update memberships set status='removed',removed_at=now() where organization_id=$1 and user_id=$2",
              [ORG_ID, USER_ID],
            )
            revoked = true
          }
          try {
            await tx.currentAccess.requireWriteAccess(request)
          } catch (error) {
            errors.push(classifyDatabaseError(error))
            throw error
          }
        }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
      expect(attempts).toBe(2)
      expect(errors).toContainEqual({ kind: 'retryable_conflict', code: '40001' })
      expect(await counts()).toEqual({ services: 0, revisions: 0, audits: 0, name: initialName })
      findings.push({
        scenario: 'independent membership revoke',
        pids,
        attempts,
        actualDriverErrors: errors,
        counts: await counts(),
        realConflict: true,
      })
    } finally {
      other.release()
    }
  }, 30000)
})
