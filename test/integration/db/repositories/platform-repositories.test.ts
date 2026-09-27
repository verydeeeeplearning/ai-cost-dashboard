import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleInvitationRepository } from '@/infrastructure/db/repositories/invitation-repository'
import { DrizzleMembershipRepository } from '@/infrastructure/db/repositories/membership-repository'
import { DrizzleOrganizationRepository } from '@/infrastructure/db/repositories/organization-repository'
import { DrizzleOrganizationUsageRepository } from '@/infrastructure/db/repositories/organization-usage-repository'
import { DrizzlePlatformRoleRepository } from '@/infrastructure/db/repositories/platform-role-repository'
import { DrizzleUserRepository } from '@/infrastructure/db/repositories/user-repository'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import {
  INVITATION_ID,
  ORG_ID,
  SECOND_ORG_ID,
  SECOND_USER_ID,
  USER_ID,
  seedPlatformIdentity,
} from '../../../support/platform-db'

describe('신원과 조직 저장소', () => {
  let database: TestDatabase

  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
  })

  afterEach(async () => {
    await database.close()
  })

  it('사용자는 Clerk ID로 찾고, 같은 계정의 중복 추가는 기존 행을 유지한다', async () => {
    const repository = new DrizzleUserRepository(database.db)
    expect(await repository.findByClerkUserId('clerk-user-1')).toMatchObject({
      id: USER_ID,
      email: 'owner@example.com',
    })
    expect(
      await repository.insertIfAbsent({
        id: '00000000-0000-4000-8000-000000000103',
        clerkUserId: 'clerk-user-1',
        email: 'changed@example.com',
        displayName: '다른 이름',
      }),
    ).toBe(false)
    expect((await repository.findByClerkUserId('clerk-user-1'))?.email).toBe('owner@example.com')
  })

  it('조직 조회는 허용한 조직 ID 안에서만 대상을 찾는다', async () => {
    const repository = new DrizzleOrganizationRepository(database.db)
    expect(await repository.findInOrganizations(ORG_ID, [ORG_ID])).toMatchObject({
      id: ORG_ID,
      name: '첫 조직',
    })
    expect((await repository.findInOrganizations(ORG_ID, [ORG_ID]))?.createdAt).toBeInstanceOf(Date)
    expect(await repository.findInOrganizations(SECOND_ORG_ID, [ORG_ID])).toBeNull()
    expect(await repository.findInOrganizations(ORG_ID, [])).toBeNull()
  })

  it('구성원 자격은 조직별 역할을 반환하고, 제거된 자격은 활성 조회에서 제외한다', async () => {
    const repository = new DrizzleMembershipRepository(database.db)
    expect(await repository.listByOrganization(ORG_ID)).toMatchObject([
      { organizationId: ORG_ID, roles: ['admin'], status: 'active' },
      { organizationId: ORG_ID, roles: ['editor'], status: 'active' },
    ])
    expect(
      await repository.remove(ORG_ID, SECOND_USER_ID, new Date('2026-09-01T00:00:00.000Z')),
    ).toBe(true)
    expect(
      await repository.remove(ORG_ID, SECOND_USER_ID, new Date('2026-09-01T00:00:00.000Z')),
    ).toBe(false)
    expect(await repository.findActive(ORG_ID, SECOND_USER_ID)).toBeNull()
    expect((await repository.listByOrganization(ORG_ID))[1]?.status).toBe('removed')
  })

  it('초대는 조직 범위와 대기 상태로 찾고, 상태 변경을 저장한다', async () => {
    const repository = new DrizzleInvitationRepository(database.db)
    await repository.insert({
      id: INVITATION_ID,
      organizationId: ORG_ID,
      email: 'guest@example.com',
      roles: ['viewer'],
      invitedBy: USER_ID,
      createdAt: new Date('2026-09-01T00:00:00.000Z'),
      expiresAt: new Date('2026-09-08T00:00:00.000Z'),
    })
    expect(await repository.findInOrganizations(INVITATION_ID, [SECOND_ORG_ID])).toBeNull()
    expect(await repository.findPending(ORG_ID, 'guest@example.com')).toMatchObject({
      id: INVITATION_ID,
      roles: ['viewer'],
    })
    expect((await repository.findPending(ORG_ID, 'guest@example.com'))?.expiresAt).toBeInstanceOf(
      Date,
    )
    expect(
      await repository.setStatus(
        INVITATION_ID,
        'revoked',
        USER_ID,
        new Date('2026-09-02T00:00:00.000Z'),
      ),
    ).toBe(true)
    expect(
      await repository.setStatus(
        INVITATION_ID,
        'revoked',
        USER_ID,
        new Date('2026-09-02T00:00:00.000Z'),
      ),
    ).toBe(false)
    expect(await repository.findPending(ORG_ID, 'guest@example.com')).toBeNull()
  })

  it('플랫폼 역할을 부여하고 회수할 때, 출처와 부여 시각을 보관한다', async () => {
    const repository = new DrizzlePlatformRoleRepository(database.db)
    await repository.grant(
      USER_ID,
      'platform_admin',
      'environment',
      null,
      new Date('2026-09-01T00:00:00.000Z'),
    )
    expect(await repository.listByUser(USER_ID)).toMatchObject([
      { role: 'platform_admin', source: 'environment' },
    ])
    await repository.revoke(USER_ID, 'platform_admin', 'environment')
    expect(await repository.listByUser(USER_ID)).toEqual([])
  })

  it('조직 사용량은 개정본 수와 저장 용량을 함께 증가시킨다', async () => {
    const repository = new DrizzleOrganizationUsageRepository(database.db)
    await repository.add(ORG_ID, 2, 2048)
    expect(await repository.find(ORG_ID)).toMatchObject({
      organizationId: ORG_ID,
      revisionCount: 2,
      storedBytes: 2048,
    })
    expect((await repository.find(SECOND_ORG_ID))?.revisionCount).toBe(0)
  })
})
