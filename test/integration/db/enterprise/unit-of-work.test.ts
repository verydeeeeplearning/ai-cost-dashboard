import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import type { Actor } from '@/domain/platform/access/authorize'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { ORG_ID, USER_ID, seedPlatformIdentity } from '../../../support/platform-db'

const actor: Actor = {
  kind: 'user',
  userId: USER_ID,
  verifiedEmail: null,
  memberships: [],
  platformRoles: [],
}
const claimedAt = new Date('2026-10-07T01:00:00Z')

describe('전사 읽기·쓰기 snapshot', () => {
  let database: TestDatabase
  let queries: string[]
  beforeEach(async () => {
    queries = []
    database = await createTestDatabase((query) =>
      queries.push(query.replace(/\s+/g, ' ').trim().toLowerCase()),
    )
    await seedPlatformIdentity(database)
  })
  afterEach(async () => database.close())

  it('읽기는 첫 업무 조회 전에 repeatable-read read-only를 설정하고 변경 포트를 노출하지 않는다', async () => {
    const work = new DrizzleEnterpriseUnitOfWork(database.db)
    const result = await work.readSnapshot(async (tx) => {
      expect('audit' in tx).toBe(false)
      expect('idempotency' in tx).toBe(false)
      expect('requireWriteAccess' in tx.currentAccess).toBe(false)
      return tx.currentAccess.requireReadAccess({
        actor,
        organizationId: ORG_ID,
        action: 'enterprise.read',
      })
    })
    expect(result.memberships[0]?.roles).toEqual(['admin'])
    const isolation = queries.findIndex((query) =>
      query.includes('set transaction isolation level repeatable read read only'),
    )
    const read = queries.findIndex((query) => query.includes('from users u'))
    expect(isolation).toBeGreaterThanOrEqual(0)
    expect(read).toBeGreaterThan(isolation)
  })

  it('감사와 멱등 완료 뒤 실패하면 둘 다 되돌린다', async () => {
    const idempotency = new DrizzleIdempotencyStore(database.db)
    await idempotency.reserve(
      {
        actorUserId: USER_ID,
        key: 'enterprise-rollback',
        route: 'enterprise',
        requestHash: 'a'.repeat(64),
        status: 'in_progress',
        responseStatus: null,
        responseBody: null,
        createdAt: claimedAt,
        expiresAt: new Date('2026-10-08T01:00:00Z'),
      },
      claimedAt,
    )
    const work = new DrizzleEnterpriseUnitOfWork(database.db)
    await expect(
      work.run(async (tx) => {
        await tx.currentAccess.requireWriteAccess({
          actor,
          organizationId: ORG_ID,
          action: 'enterprise.write',
        })
        await tx.audit.append({
          organizationId: ORG_ID,
          actor: { kind: 'user', userId: USER_ID },
          action: 'project.created',
          target: { type: 'project', id: ORG_ID },
          requestId: 'enterprise-rollback',
          beforeRevisionId: null,
          afterRevisionId: null,
          reason: null,
          details: {},
          occurredAt: claimedAt,
        })
        expect(
          await tx.idempotency.complete(USER_ID, 'enterprise-rollback', claimedAt, 200, {
            saved: true,
          }),
        ).toBe(true)
        throw new Error('평가 저장 실패')
      }),
    ).rejects.toThrow('평가 저장 실패')
    expect(
      (
        await database.client.query('select id from audit_events where request_id=$1', [
          'enterprise-rollback',
        ])
      ).rows,
    ).toEqual([])
    expect(
      (
        await database.client.query(
          'select status,response_body from idempotency_keys where key=$1',
          ['enterprise-rollback'],
        )
      ).rows,
    ).toEqual([{ status: 'in_progress', response_body: null }])
    expect(
      queries.some((query) =>
        query.includes('set transaction isolation level repeatable read read write'),
      ),
    ).toBe(true)
  })

  it('쓰기는 전달받은 역할을 무시하고 현재 DB 권한을 검사한다', async () => {
    await database.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    const staleActor: Actor = {
      ...actor,
      memberships: [{ organizationId: ORG_ID, roles: ['admin'] }],
    }
    await expect(
      new DrizzleEnterpriseUnitOfWork(database.db).writeSnapshot((tx) =>
        tx.currentAccess.requireWriteAccess({
          actor: staleActor,
          organizationId: ORG_ID,
          action: 'enterprise.write',
        }),
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
})
