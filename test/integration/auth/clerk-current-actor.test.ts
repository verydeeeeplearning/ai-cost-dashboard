import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ClerkCurrentActor } from '@/infrastructure/auth/clerk-current-actor'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import {
  ORG_ID,
  SECOND_ORG_ID,
  SECOND_USER_ID,
  USER_ID,
  seedPlatformIdentity,
} from '../../support/platform-db'

const clerk = vi.hoisted(() => ({ auth: vi.fn() }))
vi.mock('@clerk/nextjs/server', () => ({ auth: clerk.auth }))

describe('Clerk 세션 행위자 어댑터', () => {
  let database: TestDatabase

  beforeEach(async () => {
    clerk.auth.mockReset()
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
  })

  afterEach(async () => {
    await database.close()
  })

  it('세션이 없으면, 익명 행위자다', async () => {
    clerk.auth.mockResolvedValue({ userId: null })
    const actor = await new ClerkCurrentActor(new DrizzleUnitOfWork(database.db)).current()
    expect(actor).toEqual({ kind: 'anonymous' })
  })

  it('사용자 행이 있으면, 활성 구성원 자격과 플랫폼 역할을 포함한다', async () => {
    clerk.auth.mockResolvedValue({ userId: 'clerk-user-1' })
    await database.client.query(
      `insert into platform_roles (user_id, role, source)
       values ($1, 'platform_admin', 'environment')`,
      [USER_ID],
    )
    const actor = await new ClerkCurrentActor(new DrizzleUnitOfWork(database.db)).current()
    expect(actor).toEqual({
      kind: 'user',
      userId: USER_ID,
      verifiedEmail: 'owner@example.com',
      memberships: [
        { organizationId: ORG_ID, roles: ['admin'] },
        { organizationId: SECOND_ORG_ID, roles: ['admin'] },
      ],
      platformRoles: ['platform_admin'],
    })
  })

  it('제거된 구성원 자격은 행위자에 포함하지 않는다', async () => {
    clerk.auth.mockResolvedValue({ userId: 'clerk-user-2' })
    await database.client.query(
      `update memberships set status = 'removed', removed_at = now()
       where user_id = $1 and organization_id = $2`,
      [SECOND_USER_ID, ORG_ID],
    )
    const actor = await new ClerkCurrentActor(new DrizzleUnitOfWork(database.db)).current()
    expect(actor).toMatchObject({ kind: 'user', userId: SECOND_USER_ID, memberships: [] })
  })

  it('삭제 처리한 사용자는 익명 행위자다', async () => {
    clerk.auth.mockResolvedValue({ userId: 'clerk-user-2' })
    await database.client.query(
      `update users set email = null, display_name = null, deleted_at = now()
       where id = $1`,
      [SECOND_USER_ID],
    )
    const actor = await new ClerkCurrentActor(new DrizzleUnitOfWork(database.db)).current()
    expect(actor).toEqual({ kind: 'anonymous' })
  })

  it('세션의 사용자 행이 없으면, 등록 전 행위자다', async () => {
    clerk.auth.mockResolvedValue({ userId: 'clerk-new-user' })
    const actor = await new ClerkCurrentActor(new DrizzleUnitOfWork(database.db)).current()
    expect(actor).toEqual({ kind: 'registration_required', clerkUserId: 'clerk-new-user' })
  })
})
