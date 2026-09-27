import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleAuditLog } from '@/infrastructure/db/repositories/audit-log'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { ORG_ID, SECOND_ORG_ID, USER_ID, seedPlatformIdentity } from '../../../support/platform-db'

describe('감사 기록 저장소', () => {
  let database: TestDatabase

  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
  })

  afterEach(async () => {
    await database.close()
  })

  it('기간, 동작, 행위자, 커서를 조직 범위의 목록에 적용한다', async () => {
    const repository = new DrizzleAuditLog(database.db)
    const append = (
      organizationId: string,
      action: 'organization.created' | 'organization.renamed',
      day: number,
    ) =>
      repository.append({
        organizationId,
        actor: { kind: 'user', userId: USER_ID },
        action,
        target: { type: 'organization', id: organizationId },
        requestId: `request-${day}`,
        beforeRevisionId: null,
        afterRevisionId: null,
        reason: null,
        details: action === 'organization.created' ? { kind: 'team' } : {},
        occurredAt: new Date(`2026-09-0${day}T00:00:00.000Z`),
      })
    await append(ORG_ID, 'organization.created', 1)
    await append(ORG_ID, 'organization.renamed', 2)
    await append(ORG_ID, 'organization.created', 3)
    await append(SECOND_ORG_ID, 'organization.created', 4)

    const first = await repository.list(ORG_ID, { limit: 2 })
    expect(first[0]?.occurredAt).toBeInstanceOf(Date)
    expect(first.map((event) => event.action)).toEqual([
      'organization.created',
      'organization.renamed',
    ])
    expect(
      (
        await repository.list(ORG_ID, {
          limit: 2,
          cursor: { id: first[1]!.id, occurredAt: first[1]!.occurredAt },
        })
      ).map((event) => event.requestId),
    ).toEqual(['request-1'])
    expect(
      (
        await repository.list(ORG_ID, {
          limit: 10,
          from: new Date('2026-09-02T00:00:00.000Z'),
          to: new Date('2026-09-03T00:00:00.000Z'),
          actions: ['organization.created'],
          actorUserId: USER_ID,
        })
      ).map((event) => event.requestId),
    ).toEqual(['request-3'])
    expect(
      await repository.list(ORG_ID, {
        limit: 10,
        actorUserId: '00000000-0000-4000-8000-000000000102',
      }),
    ).toEqual([])
  })
})
