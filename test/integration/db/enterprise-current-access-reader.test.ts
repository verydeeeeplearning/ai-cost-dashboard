import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { EnterpriseCurrentAccessRequest } from '@/application/enterprise/ports/current-access-reader'
import type { Actor } from '@/domain/platform/access/authorize'
import { createTestDatabase, type TestDatabase } from '../../support/db'

const userId = '11111111-1111-4111-8111-111111111111'
const organizationId = '22222222-2222-4222-8222-222222222222'
const otherOrganizationId = '33333333-3333-4333-8333-333333333333'
const actor: Actor = {
  kind: 'user',
  userId,
  verifiedEmail: 'owner@example.org',
  memberships: [{ organizationId, roles: ['admin'] }],
  platformRoles: ['platform_admin'],
}
const request: EnterpriseCurrentAccessRequest = {
  actor,
  organizationId,
  action: 'enterprise.write',
}

describe('현재 전사 접근 DB 검사', () => {
  let database: TestDatabase
  const queries: string[] = []
  beforeEach(async () => {
    database = await createTestDatabase((query) => queries.push(query))
    await database.client.query('insert into users (id,clerk_user_id,email) values ($1,$2,$3)', [
      userId,
      'clerk-1',
      'owner@example.org',
    ])
    await database.client.query(
      "insert into organizations (id,name,kind,created_by) values ($1,'조직','team',$3),($2,'다른 조직','team',$3)",
      [organizationId, otherOrganizationId, userId],
    )
    await database.client.query(
      "insert into memberships (organization_id,user_id,roles,status) values ($1,$2,array['admin'],'active')",
      [organizationId, userId],
    )
    queries.length = 0
  })
  afterEach(async () => {
    await database?.close()
  })

  it('read는 DB의 현재 자격만 반환하고 사용자·조직·자격을 잠그지 않는다', async () => {
    const fresh = await new DrizzleEnterpriseCurrentAccessReader(database.db).requireReadAccess(
      request,
    )
    expect(fresh.memberships).toEqual([{ organizationId, roles: ['admin'] }])
    expect(fresh.platformRoles).toEqual([])
    expect(queries.join(' ').toLowerCase()).not.toMatch(/for (?:update|no key update)/)
  })

  it('write는 트랜잭션의 user → organization → membership 순서로 잠근다', async () => {
    await database.db.transaction(async (tx) => {
      await new DrizzleEnterpriseCurrentAccessReader(
        tx as unknown as PlatformDatabase,
        true,
      ).requireWriteAccess(request)
    })
    const locks = queries
      .filter((query) => /for (?:update|no key update)/i.test(query))
      .map((query) => query.toLowerCase())
    expect(locks).toHaveLength(3)
    expect(locks[0]).toMatch(/from users.*for no key update/s)
    expect(locks[1]).toMatch(/from organizations.*for update/s)
    expect(locks[2]).toMatch(/from memberships.*for update/s)
  })

  it('쓰기용 트랜잭션이 없는 reader는 잠금을 실행하지 않는다', async () => {
    await expect(
      new DrizzleEnterpriseCurrentAccessReader(database.db).requireWriteAccess(request),
    ).rejects.toThrow('쓰기 트랜잭션')
    expect(queries).toEqual([])
  })

  it('stale actor의 관리자 역할보다 현재 viewer 역할을 적용한다', async () => {
    await database.client.query("update memberships set roles=array['viewer'] where user_id=$1", [
      userId,
    ])
    await expect(
      new DrizzleEnterpriseCurrentAccessReader(database.db).requireReadAccess(request),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    const fresh = await new DrizzleEnterpriseCurrentAccessReader(database.db).requireReadAccess({
      ...request,
      action: 'enterprise.read',
    })
    expect(fresh.memberships[0]?.roles).toEqual(['viewer'])
  })

  it('write에서도 잠근 현재 자격으로 회수된 역할을 확인한다', async () => {
    await database.client.query("update memberships set roles=array['viewer'] where user_id=$1", [
      userId,
    ])
    await expect(
      database.db.transaction(async (tx) =>
        new DrizzleEnterpriseCurrentAccessReader(
          tx as unknown as PlatformDatabase,
          true,
        ).requireWriteAccess(request),
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('DB에 제거된 자격은 stale actor가 남아 있어도 재조회·재전송에서 거부한다', async () => {
    const reader = new DrizzleEnterpriseCurrentAccessReader(database.db)
    await reader.requireReadAccess(request)
    await database.client.query(
      "update memberships set status='removed',removed_at=now() where user_id=$1",
      [userId],
    )
    await expect(reader.requireReadAccess(request)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      database.db.transaction(async (tx) =>
        new DrizzleEnterpriseCurrentAccessReader(
          tx as unknown as PlatformDatabase,
          true,
        ).requireWriteAccess(request),
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('비활성 사용자와 익명은 조직 권한을 받지 않는다', async () => {
    await database.client.query(
      'update users set deleted_at=now(),email=null,display_name=null where id=$1',
      [userId],
    )
    await expect(
      new DrizzleEnterpriseCurrentAccessReader(database.db).requireReadAccess(request),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
    await expect(
      new DrizzleEnterpriseCurrentAccessReader(database.db).requireReadAccess({
        ...request,
        actor: { kind: 'anonymous' },
      }),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
  })

  it('비활성 사용자 write는 사용자 확인 후 조직·자격을 조회하기 전에 거부한다', async () => {
    await database.client.query(
      'update users set deleted_at=now(),email=null,display_name=null where id=$1',
      [userId],
    )
    queries.length = 0
    await expect(
      database.db.transaction(async (tx) =>
        new DrizzleEnterpriseCurrentAccessReader(
          tx as unknown as PlatformDatabase,
          true,
        ).requireWriteAccess(request),
      ),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
    expect(queries.filter((query) => /from (organizations|memberships)/i.test(query))).toEqual([])
  })

  it('플랫폼 관리자 자격이나 actor에 주장한 타 조직 자격을 현재 DB 자격으로 대신하지 않는다', async () => {
    const spoofed: Actor = {
      ...actor,
      kind: 'user',
      userId,
      verifiedEmail: null,
      memberships: [{ organizationId: otherOrganizationId, roles: ['admin'] }],
      platformRoles: ['platform_admin'],
    }
    await expect(
      new DrizzleEnterpriseCurrentAccessReader(database.db).requireReadAccess({
        ...request,
        actor: spoofed,
        organizationId: otherOrganizationId,
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('반환 직전 내부 입력의 교집합도 현재 역할로 확인한다', async () => {
    await database.client.query("update memberships set roles=array['editor'] where user_id=$1", [
      userId,
    ])
    await expect(
      new DrizzleEnterpriseCurrentAccessReader(database.db).requireReadAccess({
        ...request,
        references: [{ kind: 'organization', organizationId, dataKind: 'billing' }],
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
})
