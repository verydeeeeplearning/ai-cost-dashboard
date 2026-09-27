import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { HandleClerkUserDeleted } from '@/application/platform/use-cases/identity/handle-clerk-user-deleted'
import { HandleClerkUserUpdated } from '@/application/platform/use-cases/identity/handle-clerk-user-updated'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { ORG_ID, SECOND_USER_ID, USER_ID, seedPlatformIdentity } from '../../support/platform-db'

const now = new Date('2026-09-28T00:00:00.000Z')

describe('Clerk 사용자 변경 웹훅의 트랜잭션', () => {
  let database: TestDatabase

  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
  })

  afterEach(async () => {
    await database.close()
  })

  it('user.deleted는 프로필과 자격을 제거하고, 마지막 관리자의 대체자를 승격한다', async () => {
    const result = await new HandleClerkUserDeleted(new DrizzleUnitOfWork(database.db)).execute({
      svixId: 'msg_delete_1',
      clerkUserId: 'clerk-user-1',
      requestId: 'request-delete-1',
      now,
    })
    expect(result).toEqual({ processed: true })
    const user = await database.client.query<{
      email: string | null
      display_name: string | null
      deleted_at: Date | null
    }>('select email, display_name, deleted_at from users where id = $1', [USER_ID])
    expect(user.rows[0]).toMatchObject({ email: null, display_name: null })
    expect(user.rows[0]?.deleted_at).not.toBeNull()
    const memberships = await database.client.query<{
      user_id: string
      roles: string[]
      status: string
    }>(
      'select user_id, roles, status from memberships where organization_id = $1 order by user_id',
      [ORG_ID],
    )
    expect(memberships.rows).toEqual([
      { user_id: USER_ID, roles: ['admin'], status: 'removed' },
      { user_id: SECOND_USER_ID, roles: ['admin'], status: 'active' },
    ])
    const actions = await database.client.query<{ action: string }>(
      'select action from audit_events order by id',
    )
    expect(actions.rows.map((row) => row.action)).toContain('user.deleted')
    expect(actions.rows.map((row) => row.action)).toContain('membership.roles_changed')
    expect(actions.rows.filter((row) => row.action === 'membership.removed')).toHaveLength(2)
  })

  it('삭제한 사용자의 이메일로 보낸 초대는 이메일을 지우고 취소한다', async () => {
    const invitationId = '00000000-0000-4000-8000-000000000311'
    await database.client.query(
      `insert into invitations (id, organization_id, email, roles, status, invited_by, expires_at)
       values ($1, $2, 'owner@example.com', array['viewer']::text[], 'pending', $3,
               now() + interval '7 days')`,
      [invitationId, ORG_ID, SECOND_USER_ID],
    )
    await new HandleClerkUserDeleted(new DrizzleUnitOfWork(database.db)).execute({
      svixId: 'msg_delete_2',
      clerkUserId: 'clerk-user-1',
      requestId: 'request-delete-2',
      now,
    })
    const invitation = await database.client.query<{ email: string | null; status: string }>(
      'select email, status from invitations where id = $1',
      [invitationId],
    )
    expect(invitation.rows[0]).toEqual({ email: null, status: 'revoked' })
    expect(
      (
        await database.client.query<{ action: string }>(
          "select action from audit_events where action = 'invitation.revoked'",
        )
      ).rows,
    ).toHaveLength(1)
  })

  it('user.updated는 확인된 이메일과 이름, 동기화 시각을 갱신한다', async () => {
    const useCase = new HandleClerkUserUpdated(new DrizzleUnitOfWork(database.db))
    expect(
      await useCase.execute({
        svixId: 'msg_update_1',
        clerkUserId: 'clerk-user-2',
        email: 'NEW@EXAMPLE.COM',
        displayName: '새 이름',
        requestId: 'request-update-1',
        now,
      }),
    ).toEqual({ processed: true })
    const user = await database.client.query<{
      email: string | null
      display_name: string | null
      profile_synced_at: Date | null
    }>('select email, display_name, profile_synced_at from users where id = $1', [SECOND_USER_ID])
    expect(user.rows[0]).toMatchObject({ email: 'new@example.com', display_name: '새 이름' })
    expect(user.rows[0]?.profile_synced_at).not.toBeNull()
  })

  it('같은 svix-id의 두 번째 변경은 적용하지 않는다', async () => {
    const useCase = new HandleClerkUserUpdated(new DrizzleUnitOfWork(database.db))
    const input = {
      svixId: 'msg_update_2',
      clerkUserId: 'clerk-user-2',
      email: 'member@example.com',
      displayName: '첫 이름',
      requestId: 'request-update-2',
      now,
    }
    expect(await useCase.execute(input)).toEqual({ processed: true })
    expect(await useCase.execute({ ...input, displayName: '두 번째 이름' })).toEqual({
      processed: false,
    })
    const user = await database.client.query<{ display_name: string | null }>(
      'select display_name from users where id = $1',
      [SECOND_USER_ID],
    )
    expect(user.rows[0]?.display_name).toBe('첫 이름')
  })

  it('감사 기록 추가가 실패하면, 삭제와 수신 ID 기록을 함께 되돌린다', async () => {
    await database.client.exec(`
      create function reject_webhook_audit() returns trigger language plpgsql as $$
      begin raise exception using errcode = 'P0001', message = 'audit blocked'; end; $$;
      create trigger reject_webhook_audit_insert before insert on audit_events
        for each row execute function reject_webhook_audit();
    `)
    await expect(
      new HandleClerkUserDeleted(new DrizzleUnitOfWork(database.db)).execute({
        svixId: 'msg_rollback',
        clerkUserId: 'clerk-user-1',
        requestId: 'request-rollback',
        now,
      }),
    ).rejects.toThrow()
    expect(
      (
        await database.client.query<{ email: string | null }>(
          'select email from users where id = $1',
          [USER_ID],
        )
      ).rows[0]?.email,
    ).toBe('owner@example.com')
    expect((await database.client.query('select svix_id from webhook_events')).rows).toEqual([])
  })
})
