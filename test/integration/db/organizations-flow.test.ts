import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ChangeMemberRoles } from '@/application/platform/use-cases/organizations/change-member-roles'
import { AcceptInvitation } from '@/application/platform/use-cases/organizations/accept-invitation'
import { CreateInvitation } from '@/application/platform/use-cases/organizations/create-invitation'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { ORG_ID, SECOND_USER_ID, USER_ID, seedPlatformIdentity } from '../../support/platform-db'

describe('조직 역할 변경의 트랜잭션', () => {
  let database: TestDatabase

  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
  })

  afterEach(async () => {
    await database.close()
  })

  it('마지막 관리자 위반은 역할과 감사를 바꾸지 않고, 허용한 변경은 둘 다 기록한다', async () => {
    const context = {
      actor: {
        kind: 'user' as const,
        userId: USER_ID,
        verifiedEmail: 'owner@example.com',
        memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
        platformRoles: [],
      },
      requestId: 'request-1',
      now: new Date('2026-09-01T00:00:00.000Z'),
    }
    const useCase = new ChangeMemberRoles(new DrizzleUnitOfWork(database.db))
    await expect(useCase.execute(context, ORG_ID, USER_ID, ['viewer'])).rejects.toMatchObject({
      code: 'LAST_ADMIN_REQUIRED',
    })
    const before = await database.client.query<{ roles: string[] }>(
      'select roles from memberships where organization_id = $1 and user_id = $2',
      [ORG_ID, USER_ID],
    )
    expect(before.rows[0]?.roles).toEqual(['admin'])
    expect((await database.client.query('select id from audit_events')).rows).toEqual([])

    await useCase.execute(context, ORG_ID, SECOND_USER_ID, ['budget_approver'])
    const after = await database.client.query<{ roles: string[] }>(
      'select roles from memberships where organization_id = $1 and user_id = $2',
      [ORG_ID, SECOND_USER_ID],
    )
    expect(after.rows[0]?.roles).toEqual(['budget_approver'])
    expect(
      (await database.client.query<{ action: string }>('select action from audit_events')).rows,
    ).toEqual([{ action: 'membership.roles_changed' }])
  })

  it('초대 수락은 제거된 구성원 자격을 다시 활성화하고, 초대와 감사 기록도 함께 변경한다', async () => {
    await database.client.query(
      `update memberships set status = 'removed', removed_at = now()
        where organization_id = $1 and user_id = $2`,
      [ORG_ID, SECOND_USER_ID],
    )
    const invitationId = '00000000-0000-4000-8000-000000000301'
    await database.client.query(
      `insert into invitations
         (id, organization_id, email, roles, status, invited_by, created_at, expires_at)
       values ($1, $2, 'member@example.com', array['viewer']::text[], 'pending', $3,
               '2026-09-01T00:00:00.000Z', '2026-09-08T00:00:00.000Z')`,
      [invitationId, ORG_ID, USER_ID],
    )
    const context = {
      actor: {
        kind: 'user' as const,
        userId: SECOND_USER_ID,
        verifiedEmail: 'member@example.com',
        memberships: [],
        platformRoles: [],
      },
      requestId: 'request-2',
      now: new Date('2026-09-02T00:00:00.000Z'),
    }
    const useCase = new AcceptInvitation({
      unitOfWork: new DrizzleUnitOfWork(database.db),
      identityProvider: {
        verifiedProfile: async () => ({
          verifiedEmail: 'member@example.com',
          displayName: '구성원',
        }),
      },
    })
    expect(
      (await useCase.execute(context, invitationId, 'clerk-user-2')).organization.roles,
    ).toEqual(['viewer'])
    const membership = await database.client.query<{ roles: string[]; status: string }>(
      'select roles, status from memberships where organization_id = $1 and user_id = $2',
      [ORG_ID, SECOND_USER_ID],
    )
    expect(membership.rows[0]).toEqual({ roles: ['viewer'], status: 'active' })
    expect(
      (
        await database.client.query<{ status: string }>(
          'select status from invitations where id = $1',
          [invitationId],
        )
      ).rows[0]?.status,
    ).toBe('accepted')
    expect(
      (await database.client.query<{ action: string }>('select action from audit_events')).rows,
    ).toEqual([{ action: 'invitation.accepted' }])
  })

  it('개인 조직에 초대를 만들면, 조직 종류와 초대 및 감사 기록을 함께 저장한다', async () => {
    await database.client.query("update organizations set kind = 'personal' where id = $1", [
      ORG_ID,
    ])
    const context = {
      actor: {
        kind: 'user' as const,
        userId: USER_ID,
        verifiedEmail: 'owner@example.com',
        memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
        platformRoles: [],
      },
      requestId: 'request-3',
      now: new Date('2026-09-01T00:00:00.000Z'),
    }
    const result = await new CreateInvitation({
      unitOfWork: new DrizzleUnitOfWork(database.db),
      ids: { next: () => '00000000-0000-4000-8000-000000000303' },
    }).execute(context, ORG_ID, 'new@example.com', ['viewer', 'editor'])
    expect(result).toMatchObject({ email: 'new@example.com', roles: ['editor'], status: 'pending' })
    expect(
      (
        await database.client.query<{ kind: string }>(
          'select kind from organizations where id = $1',
          [ORG_ID],
        )
      ).rows[0]?.kind,
    ).toBe('team')
    expect(
      (await database.client.query<{ action: string }>('select action from audit_events')).rows,
    ).toEqual([{ action: 'invitation.created' }])
  })

  it('만료된 같은 이메일 초대를 대체하면, 부분 고유 인덱스를 지키고 이전 초대를 기록한다', async () => {
    const oldId = '00000000-0000-4000-8000-000000000304'
    const newId = '00000000-0000-4000-8000-000000000305'
    await database.client.query(
      `insert into invitations
         (id, organization_id, email, roles, status, invited_by, created_at, expires_at)
       values ($1, $2, 'expired@example.com', array['viewer']::text[], 'pending', $3,
               '2026-09-01T00:00:00.000Z', '2026-09-08T00:00:00.000Z')`,
      [oldId, ORG_ID, USER_ID],
    )
    const context = {
      actor: {
        kind: 'user' as const,
        userId: USER_ID,
        verifiedEmail: 'owner@example.com',
        memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
        platformRoles: [],
      },
      requestId: 'request-reinvite',
      now: new Date('2026-09-08T00:00:00.000Z'),
    }
    const result = await new CreateInvitation({
      unitOfWork: new DrizzleUnitOfWork(database.db),
      ids: { next: () => newId },
    }).execute(context, ORG_ID, 'expired@example.com', ['editor'])
    expect(result.id).toBe(newId)
    const invitations = await database.client.query<{ id: string; status: string }>(
      'select id, status from invitations where organization_id = $1 and email = $2 order by id',
      [ORG_ID, 'expired@example.com'],
    )
    expect(invitations.rows).toEqual([
      { id: oldId, status: 'revoked' },
      { id: newId, status: 'pending' },
    ])
    expect(
      (
        await database.client.query<{ action: string }>(
          'select action from audit_events order by id',
        )
      ).rows,
    ).toEqual([{ action: 'invitation.revoked' }, { action: 'invitation.created' }])
  })

  it('새 초대 저장이 실패하면, 이전 만료 초대의 취소도 되돌린다', async () => {
    const oldId = '00000000-0000-4000-8000-000000000306'
    await database.client.query(
      `insert into invitations
         (id, organization_id, email, roles, status, invited_by, created_at, expires_at)
       values ($1, $2, 'expired@example.com', array['viewer']::text[], 'pending', $3,
               '2026-09-01T00:00:00.000Z', '2026-09-08T00:00:00.000Z')`,
      [oldId, ORG_ID, USER_ID],
    )
    const context = {
      actor: {
        kind: 'user' as const,
        userId: USER_ID,
        verifiedEmail: 'owner@example.com',
        memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
        platformRoles: [],
      },
      requestId: 'request-reinvite-failure',
      now: new Date('2026-09-08T00:00:00.000Z'),
    }
    await expect(
      new CreateInvitation({
        unitOfWork: new DrizzleUnitOfWork(database.db),
        ids: { next: () => oldId },
      }).execute(context, ORG_ID, 'expired@example.com', ['editor']),
    ).rejects.toThrow()
    expect(
      (
        await database.client.query<{ status: string }>(
          'select status from invitations where id = $1',
          [oldId],
        )
      ).rows[0]?.status,
    ).toBe('pending')
    expect((await database.client.query('select id from audit_events')).rows).toEqual([])
  })
})
