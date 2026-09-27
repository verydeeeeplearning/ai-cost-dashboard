import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleOrganizationRepository } from '@/infrastructure/db/repositories/organization-repository'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { ORG_ID, USER_ID, seedPlatformIdentity } from '../../support/platform-db'

describe('플랫폼 작업 단위', () => {
  let database: TestDatabase

  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
  })

  afterEach(async () => {
    await database.close()
  })

  it('트랜잭션 안의 예외는 조직 변경과 감사 기록을 함께 취소한다', async () => {
    const unitOfWork = new DrizzleUnitOfWork(database.db)
    await expect(
      unitOfWork.run(async (tx) => {
        await tx.organizations.rename(ORG_ID, '변경한 조직')
        await tx.audit.append({
          organizationId: ORG_ID,
          actor: { kind: 'user', userId: USER_ID },
          action: 'organization.renamed',
          target: { type: 'organization', id: ORG_ID },
          requestId: 'request-1',
          beforeRevisionId: null,
          afterRevisionId: null,
          reason: null,
          details: {},
          occurredAt: new Date('2026-09-01T00:00:00.000Z'),
        })
        throw new Error('업무 변경 실패')
      }),
    ).rejects.toThrow('업무 변경 실패')
    const organization = new DrizzleOrganizationRepository(database.db)
    expect((await organization.findInOrganizations(ORG_ID, [ORG_ID]))?.name).toBe('첫 조직')
    expect(
      (await database.client.query('select count(*)::int as count from audit_events')).rows[0],
    ).toMatchObject({ count: 0 })
  })

  it('잠금 조회는 트랜잭션 밖에서 거부하고, 안에서만 허용한다', async () => {
    const repository = new DrizzleOrganizationRepository(database.db)
    await expect(repository.lockForUpdate(ORG_ID)).rejects.toThrow()
    const unitOfWork = new DrizzleUnitOfWork(database.db)
    await unitOfWork.run(async (tx) => {
      expect(await tx.organizations.lockForUpdate(ORG_ID)).toMatchObject({ id: ORG_ID })
    })
  })

  it('사용자, 구성원, 초대, 플랫폼 역할, 사용량 저장소를 한 트랜잭션에 제공한다', async () => {
    const unitOfWork = new DrizzleUnitOfWork(database.db)
    await unitOfWork.run(async (tx) => {
      expect(await tx.users.findByClerkUserId('clerk-user-1')).toMatchObject({ id: USER_ID })
      expect(await tx.memberships.findActive(ORG_ID, USER_ID)).toMatchObject({ roles: ['admin'] })
      expect(await tx.invitations.findPending(ORG_ID, 'missing@example.com')).toBeNull()
      expect(await tx.platformRoles.listByUser(USER_ID)).toEqual([])
      expect(await tx.usage.find(ORG_ID)).toMatchObject({ revisionCount: 0, storedBytes: 0 })
    })
  })
})
