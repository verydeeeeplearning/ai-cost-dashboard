import type { TestDatabase } from './db'
import { assertEnterpriseUuid } from '@/domain/enterprise/context'

export const USER_ID = '00000000-0000-4000-8000-000000000101'
export const SECOND_USER_ID = '00000000-0000-4000-8000-000000000102'
export const ORG_ID = '00000000-0000-4000-8000-000000000201'
export const SECOND_ORG_ID = '00000000-0000-4000-8000-000000000202'
export const INVITATION_ID = '00000000-0000-4000-8000-000000000301'

/** 저장소 통합 테스트가 사용하는 사용자 2명과 조직 2개를 만든다. */
export async function seedPlatformIdentity(
  database: TestDatabase,
  organizationId = ORG_ID,
): Promise<void> {
  assertEnterpriseUuid(organizationId, 'organizationId')
  await database.client.query(
    `insert into users (id, clerk_user_id, email, display_name) values
      ($1, 'clerk-user-1', 'owner@example.com', '관리자'),
      ($2, 'clerk-user-2', 'member@example.com', '구성원')`,
    [USER_ID, SECOND_USER_ID],
  )
  await database.client.query(
    `insert into organizations (id, name, kind, created_by) values
      ($1, '첫 조직', 'team', $3),
      ($2, '다른 조직', 'team', $3)`,
    [organizationId, SECOND_ORG_ID, USER_ID],
  )
  await database.client.query(
    `insert into memberships (organization_id, user_id, roles, status) values
      ($1, $3, array['admin']::text[], 'active'),
      ($1, $4, array['editor']::text[], 'active'),
      ($2, $3, array['admin']::text[], 'active')`,
    [organizationId, SECOND_ORG_ID, USER_ID, SECOND_USER_ID],
  )
  await database.client.query(
    'insert into organization_usage (organization_id, revision_count, stored_bytes) values ($1, 0, 0), ($2, 0, 0)',
    [organizationId, SECOND_ORG_ID],
  )
}
