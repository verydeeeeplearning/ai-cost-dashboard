import 'server-only'
import { sql } from 'drizzle-orm'
import { requireEnterpriseAccess } from '@/application/enterprise/access'
import type {
  EnterpriseCurrentAccessRequest,
  EnterpriseCurrentActor,
  EnterpriseCurrentWriteAccessReader,
} from '@/application/enterprise/ports/current-access-reader'
import { PlatformError } from '@/application/platform/platform-errors'
import { ORGANIZATION_ROLES, type OrganizationRole } from '@/domain/platform/access/roles'
import type { PlatformDatabase } from './platform-database'

interface CurrentUserRow {
  id: string
  email: string | null
  deleted_at: Date | string | null
}
interface CurrentMembershipRow {
  roles: string[] | null
}

/** 조직 권한은 현재 DB 자격에서만 계산합니다. 격리 수준과 transaction 수명은 UoW가 설정합니다. */
export class DrizzleEnterpriseCurrentAccessReader implements EnterpriseCurrentWriteAccessReader {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly inWriteTransaction = false,
  ) {}

  async requireReadAccess(
    request: EnterpriseCurrentAccessRequest,
  ): Promise<EnterpriseCurrentActor> {
    if (request.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
    const result = await this.database.execute(sql`
      select u.id, u.email, u.deleted_at, m.roles
      from users u
      left join organizations o on o.id = ${request.organizationId}
      left join memberships m on m.organization_id = o.id and m.user_id = u.id and m.status = 'active'
      where u.id = ${request.actor.userId}
    `)
    const row = result.rows[0] as (CurrentUserRow & CurrentMembershipRow) | undefined
    return this.authorizeCurrent(request, row, row?.roles ?? null)
  }

  async requireWriteAccess(
    request: EnterpriseCurrentAccessRequest,
  ): Promise<EnterpriseCurrentActor> {
    if (!this.inWriteTransaction)
      throw new Error('현재 접근의 행 잠금은 쓰기 트랜잭션에서만 사용할 수 있습니다.')
    if (request.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
    const userResult = await this.database.execute(sql`
      select id, email, deleted_at from users where id = ${request.actor.userId} for no key update
    `)
    const user = userResult.rows[0] as CurrentUserRow | undefined
    if (user === undefined || user.deleted_at !== null) throw new PlatformError('UNAUTHENTICATED')
    const organization = await this.database.execute(sql`
      select id from organizations where id = ${request.organizationId} for update
    `)
    if (organization.rows.length !== 1) throw new PlatformError('NOT_FOUND')
    const membership = await this.database.execute(sql`
      select roles from memberships where organization_id = ${request.organizationId}
        and user_id = ${request.actor.userId} and status = 'active' for update
    `)
    const current = membership.rows[0] as CurrentMembershipRow | undefined
    return this.authorizeCurrent(request, user, current?.roles ?? null)
  }

  private authorizeCurrent(
    request: EnterpriseCurrentAccessRequest,
    user: CurrentUserRow | undefined,
    roles: string[] | null,
  ): EnterpriseCurrentActor {
    if (request.actor.kind !== 'user' || user === undefined || user.deleted_at !== null) {
      throw new PlatformError('UNAUTHENTICATED')
    }
    if (roles === null) throw new PlatformError('NOT_FOUND')
    if (
      roles.length === 0 ||
      roles.some((role) => !ORGANIZATION_ROLES.includes(role as OrganizationRole))
    ) {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    const actor: EnterpriseCurrentActor = {
      kind: 'user',
      userId: user.id,
      verifiedEmail: request.actor.verifiedEmail === user.email ? user.email : null,
      memberships: [{ organizationId: request.organizationId, roles: roles as OrganizationRole[] }],
      platformRoles: [],
    }
    requireEnterpriseAccess(actor, request.organizationId, request.action, request.references)
    return actor
  }
}
