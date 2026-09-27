import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../../support/db'

const USER_ID = '00000000-0000-4000-8000-000000000101'
const ORG_ID = '00000000-0000-4000-8000-000000000201'
const INVITATION_ID = '00000000-0000-4000-8000-000000000301'

describe('신원과 감사 스키마(마이그레이션 0002)', () => {
  let database: TestDatabase

  beforeEach(async () => {
    database = await createTestDatabase()
    await database.client.query(
      `insert into users (id, clerk_user_id, email, display_name)
       values ($1, 'clerk-user-1', 'owner@example.com', '관리자')`,
      [USER_ID],
    )
    await database.client.query(
      `insert into organizations (id, name, kind, created_by)
       values ($1, '내 조직', 'personal', $2)`,
      [ORG_ID, USER_ID],
    )
  })

  afterEach(async () => {
    await database.close()
  })

  it('역할 배열은 4개 조직 역할의 비어 있지 않은 부분 집합이다', async () => {
    await database.client.query(
      `insert into memberships (organization_id, user_id, roles, status)
       values ($1, $2, array['viewer','editor']::text[], 'active')`,
      [ORG_ID, USER_ID],
    )
    for (const roles of [[], ['owner']]) {
      await expect(
        database.client.query(
          'update memberships set roles = $1::text[] where organization_id = $2',
          [roles, ORG_ID],
        ),
      ).rejects.toMatchObject({ code: '23514' })
    }
  })

  it('같은 조직과 이메일의 대기 중인 초대는 1개만 허용한다', async () => {
    await database.client.query(
      `insert into invitations (id, organization_id, email, roles, status, invited_by, expires_at)
       values ($1, $2, 'guest@example.com', array['viewer']::text[], 'pending', $3,
               now() + interval '7 days')`,
      [INVITATION_ID, ORG_ID, USER_ID],
    )
    const duplicate = () =>
      database.client.query(
        `insert into invitations (id, organization_id, email, roles, status, invited_by, expires_at)
       values ('00000000-0000-4000-8000-000000000302', $1, 'guest@example.com',
               array['editor']::text[], 'pending', $2, now() + interval '7 days')`,
        [ORG_ID, USER_ID],
      )
    await expect(duplicate()).rejects.toMatchObject({ code: '23505' })
    await database.client.query("update invitations set status = 'revoked' where id = $1", [
      INVITATION_ID,
    ])
    await duplicate()
  })

  it('삭제된 사용자는 이메일과 이름을 유지할 수 없다', async () => {
    await expect(
      database.client.query('update users set deleted_at = now() where id = $1', [USER_ID]),
    ).rejects.toMatchObject({ code: '23514' })
    await database.client.query(
      'update users set email = null, display_name = null, deleted_at = now() where id = $1',
      [USER_ID],
    )
  })

  it('감사 기록의 수정, 삭제, 전체 삭제는 P0001로 거부한다', async () => {
    await database.client.query(
      `insert into audit_events
         (organization_id, actor_kind, actor_user_id, action, target_type, target_id, request_id)
       values ($1, 'user', $2, 'organization.created', 'organization', $1::uuid::text, 'request-1')`,
      [ORG_ID, USER_ID],
    )
    for (const query of [
      "update audit_events set action = 'organization.renamed'",
      'delete from audit_events',
      'truncate audit_events',
    ]) {
      await expect(database.client.query(query)).rejects.toMatchObject({ code: 'P0001' })
    }
  })

  it('감사 기록의 행위자 종류와 행위자 열이 일치해야 한다', async () => {
    await expect(
      database.client.query(
        `insert into audit_events
           (organization_id, actor_kind, action, target_type, target_id, request_id)
         values ($1, 'user', 'organization.created', 'organization', $1::uuid::text, 'request-1')`,
        [ORG_ID],
      ),
    ).rejects.toMatchObject({ code: '23514' })
    await expect(
      database.client.query(
        `insert into audit_events
           (organization_id, actor_kind, actor_user_id, actor_source, action, target_type,
            target_id, request_id)
         values ($1, 'system', $2, 'clerk_webhook', 'user.deleted', 'user', $2::uuid::text, 'request-2')`,
        [ORG_ID, USER_ID],
      ),
    ).rejects.toMatchObject({ code: '23514' })
  })

  it('조직 사용량의 개정본 수와 저장 용량은 0 이상이다', async () => {
    await database.client.query(
      'insert into organization_usage (organization_id, revision_count, stored_bytes) values ($1, 0, 0)',
      [ORG_ID],
    )
    for (const query of [
      'update organization_usage set revision_count = -1 where organization_id = $1',
      'update organization_usage set stored_bytes = -1 where organization_id = $1',
    ]) {
      await expect(database.client.query(query, [ORG_ID])).rejects.toMatchObject({ code: '23514' })
    }
  })
})
