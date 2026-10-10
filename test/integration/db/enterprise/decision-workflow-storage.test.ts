import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleDecisionWorkflowRepository } from '@/infrastructure/db/repositories/decision-workflow-repository'
import { decisionWorkflowRevisionHash } from '@/infrastructure/persistence/decision-workflow-schema'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { ORG_ID, SECOND_ORG_ID, USER_ID, seedPlatformIdentity } from '../../../support/platform-db'
import { workflowFixture } from '../../../support/decision-workflow'

describe('의사결정 작업 저장과 UoW', () => {
  let database: TestDatabase
  let uow: DrizzleEnterpriseUnitOfWork
  beforeAll(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
    uow = new DrizzleEnterpriseUnitOfWork(database.db)
  })
  afterAll(async () => {
    await database?.close()
  })

  it('동일 조직·mode에서만 읽으며 읽기 포트에는 쓰기가 없다', async () => {
    const f = workflowFixture()
    await uow.writeSnapshot(async (tx) => {
      await tx.workflow!.insert(f.identity)
      expect(
        await tx.workflow!.appendRevision(f.identity, {
          revision: f.revision,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
    })
    await uow.readSnapshot(async (tx) => {
      expect('insert' in tx.workflow!).toBe(false)
      expect(await tx.workflow!.getRevision(f.identity, f.revision.id)).toEqual(f.revision)
      expect(
        await tx.workflow!.getById({ ...f.identity, dataMode: 'customer' }, f.identity.id),
      ).toBeNull()
      expect(
        await tx.workflow!.getRevision(
          { ...f.identity, organizationId: SECOND_ORG_ID },
          f.revision.id,
        ),
      ).toBeNull()
      expect(
        (await tx.workflow!.findByNaturalKey(f.identity, 'work_item', f.identity.naturalKey))
          ?.generation,
      ).toBe(1)
    })
  })

  it('개정과 head를 함께 저장하며 stale CAS는 이력을 추가하지 않는다', async () => {
    const f = workflowFixture()
    await uow.writeSnapshot(async (tx) => {
      await tx.workflow!.insert(f.identity)
      await tx.workflow!.appendRevision(f.identity, {
        revision: f.revision,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
    })
    const value = {
      ...f.revision,
      id: randomUUID(),
      revisionNo: 2,
      parentRevisionId: f.revision.id,
      createdAt: '2026-10-10T00:01:00.000Z',
    }
    const next = { ...value, payloadHash: decisionWorkflowRevisionHash(value) }
    await uow.writeSnapshot(async (tx) => {
      expect(
        await tx.workflow!.appendRevision(f.identity, {
          revision: next,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(false)
      expect(await tx.workflow!.getRevision(f.identity, next.id)).toBeNull()
      expect(
        await tx.workflow!.appendRevision(f.identity, {
          revision: next,
          expectedRevisionId: f.revision.id,
          expectedGeneration: 1,
        }),
      ).toBe(true)
    })
    expect(
      await new DrizzleDecisionWorkflowRepository(database.db).getRevision(
        f.identity,
        f.revision.id,
      ),
    ).toEqual(f.revision)
  })

  it('중복 자연키와 거짓 고정 안건 참조를 DB에서 거부한다', async () => {
    const f = workflowFixture()
    await uow.writeSnapshot((tx) => tx.workflow!.insert(f.identity))
    await expect(
      uow.writeSnapshot((tx) => tx.workflow!.insert({ ...f.identity, id: randomUUID() })),
    ).rejects.toThrow()
    const value = { ...f.revision, caseRevisionId: randomUUID() }
    await expect(
      uow.writeSnapshot((tx) =>
        tx.workflow!.appendRevision(f.identity, {
          revision: { ...value, payloadHash: decisionWorkflowRevisionHash(value) },
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ),
    ).rejects.toThrow()
    expect(
      (await new DrizzleDecisionWorkflowRepository(database.db).getById(f.identity, f.identity.id))
        ?.generation,
    ).toBe(0)
  })

  it('같은 natural key를 다른 조직에 저장해도 서로 조회되지 않는다', async () => {
    const f = workflowFixture()
    const other = { ...f.identity, id: randomUUID(), organizationId: SECOND_ORG_ID }
    await uow.writeSnapshot(async (tx) => {
      await tx.workflow!.insert(f.identity)
      await tx.workflow!.insert(other)
    })
    const reader = new DrizzleDecisionWorkflowRepository(database.db)
    expect(
      (await reader.findByNaturalKey(f.identity, 'work_item', f.identity.naturalKey))?.id,
    ).toBe(f.identity.id)
    expect((await reader.findByNaturalKey(other, 'work_item', other.naturalKey))?.id).toBe(other.id)
    await expect(
      uow.writeSnapshot((tx) =>
        tx.workflow!.appendRevision(other, {
          revision: f.revision,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ),
    ).rejects.toThrow()
  })

  it('감사 실패 시 업무 개정과 멱등 완료가 모두 rollback된다', async () => {
    const f = workflowFixture(),
      key = randomUUID(),
      now = new Date(f.identity.createdAt)
    const idempotency = new DrizzleIdempotencyStore(database.db)
    await idempotency.reserve(
      {
        actorUserId: USER_ID,
        key,
        route: 'workflow-fixture',
        requestHash: 'a'.repeat(64),
        status: 'in_progress',
        responseStatus: null,
        responseBody: null,
        createdAt: now,
        expiresAt: new Date(now.getTime() + 3600000),
      },
      now,
    )
    await expect(
      uow.writeSnapshot(async (tx) => {
        await tx.workflow!.insert(f.identity)
        await tx.workflow!.appendRevision(f.identity, {
          revision: f.revision,
          expectedRevisionId: null,
          expectedGeneration: 0,
        })
        expect(await tx.idempotency.complete(USER_ID, key, now, 201, { id: f.identity.id })).toBe(
          true,
        )
        await tx.audit.append({
          organizationId: ORG_ID,
          actor: { kind: 'user', userId: randomUUID() },
          action: 'project.created',
          target: { type: 'project', id: f.identity.id },
          requestId: key,
          beforeRevisionId: null,
          afterRevisionId: f.revision.id,
          reason: null,
          details: {},
          occurredAt: now,
        })
      }),
    ).rejects.toThrow()
    expect(
      await new DrizzleDecisionWorkflowRepository(database.db).getById(f.identity, f.identity.id),
    ).toBeNull()
    expect(
      (
        await database.client.query<{ status: string }>(
          'select status from idempotency_keys where key=$1',
          [key],
        )
      ).rows[0]?.status,
    ).toBe('in_progress')
  })

  it('SQL 직접 수정·삭제·truncate와 잘못된 hash 삽입을 차단한다', async () => {
    const f = workflowFixture()
    await uow.writeSnapshot(async (tx) => {
      await tx.workflow!.insert(f.identity)
      await tx.workflow!.appendRevision(f.identity, {
        revision: f.revision,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
    })
    await expect(
      database.client.query(
        'update enterprise_workflow_revisions set payload_hash=$1 where id=$2',
        ['f'.repeat(64), f.revision.id],
      ),
    ).rejects.toThrow()
    await expect(
      database.client.query('delete from enterprise_workflow_revisions where id=$1', [
        f.revision.id,
      ]),
    ).rejects.toThrow()
    await expect(
      database.client.exec('truncate enterprise_workflow_revisions cascade'),
    ).rejects.toThrow()
    await expect(
      database.client.query('update enterprise_workflow_records set generation=99 where id=$1', [
        f.identity.id,
      ]),
    ).rejects.toThrow()
    await expect(
      new DrizzleDecisionWorkflowRepository(database.db).insert(workflowFixture().identity),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })

  it('업무 개정·감사·멱등 성공 응답을 같은 transaction에서 확정한다', async () => {
    const f = workflowFixture(),
      key = randomUUID(),
      now = new Date(f.identity.createdAt)
    await new DrizzleIdempotencyStore(database.db).reserve(
      {
        actorUserId: USER_ID,
        key,
        route: 'workflow-success-fixture',
        requestHash: 'b'.repeat(64),
        status: 'in_progress',
        responseStatus: null,
        responseBody: null,
        createdAt: now,
        expiresAt: new Date(now.getTime() + 3600000),
      },
      now,
    )
    await uow.writeSnapshot(async (tx) => {
      await tx.workflow!.insert(f.identity)
      await tx.workflow!.appendRevision(f.identity, {
        revision: f.revision,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      await tx.audit.append({
        organizationId: ORG_ID,
        actor: { kind: 'user', userId: USER_ID },
        action: 'project.created',
        target: { type: 'project', id: f.identity.id },
        requestId: key,
        beforeRevisionId: null,
        afterRevisionId: f.revision.id,
        reason: '합성 UoW 원자성 시험',
        details: {},
        occurredAt: now,
      })
      expect(
        await tx.idempotency.complete(USER_ID, key, now, 201, { revisionId: f.revision.id }),
      ).toBe(true)
    })
    expect(
      await new DrizzleDecisionWorkflowRepository(database.db).getRevision(
        f.identity,
        f.revision.id,
      ),
    ).toEqual(f.revision)
    expect(
      (
        await database.client.query<{ count: number }>(
          'select count(*)::int as count from audit_events where request_id=$1',
          [key],
        )
      ).rows[0]?.count,
    ).toBe(1)
    expect(
      (
        await database.client.query<{ status: string; response_body: unknown }>(
          'select status,response_body from idempotency_keys where key=$1',
          [key],
        )
      ).rows[0],
    ).toEqual({ status: 'completed', response_body: { revisionId: f.revision.id } })
  })

  it('동률 시각의 목록을 ID cursor로 중복 없이 조회한다', async () => {
    const fixtures = Array.from({ length: 3 }, () => workflowFixture())
    await uow.writeSnapshot(async (tx) => {
      for (const f of fixtures) await tx.workflow!.insert(f.identity)
    })
    const reader = new DrizzleDecisionWorkflowRepository(database.db)
    const first = await reader.list(fixtures[0]!.identity, { kind: 'work_item', limit: 2 })
    const last = first.at(-1)!
    const second = await reader.list(fixtures[0]!.identity, {
      kind: 'work_item',
      limit: 2,
      cursor: { updatedAt: last.updatedAt, id: last.id },
    })
    expect(first.map((v) => v.id).some((id) => second.some((v) => v.id === id))).toBe(false)
    await expect(
      reader.list(fixtures[0]!.identity, { kind: 'work_item', limit: 0 }),
    ).rejects.toThrow()
  })
})
