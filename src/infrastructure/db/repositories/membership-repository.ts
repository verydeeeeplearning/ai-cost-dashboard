import { sql } from 'drizzle-orm'
import type { MembershipRepository } from '@/application/platform/ports/repositories'
import type { Membership } from '@/domain/platform/organizations/membership'
import type { OrganizationRole } from '@/domain/platform/access/roles'
import type { PlatformDatabase } from './platform-database'

interface MembershipRow {
  organization_id: string
  user_id: string
  roles: string[]
  status: Membership['status']
  joined_at: Date | string
}

function toMembership(row: MembershipRow): Membership {
  return {
    organizationId: row.organization_id,
    userId: row.user_id,
    roles: row.roles as OrganizationRole[],
    status: row.status,
    joinedAt: new Date(row.joined_at),
  }
}

export class DrizzleMembershipRepository implements MembershipRepository {
  constructor(private readonly database: PlatformDatabase) {}

  async insert(membership: Membership): Promise<void> {
    await this.database.execute(sql`
      insert into memberships
        (organization_id, user_id, roles, status, joined_at, created_at, updated_at)
      values (${membership.organizationId}, ${membership.userId},
              array[${sql.join(
                membership.roles.map((role) => sql`${role}`),
                sql`, `,
              )}]::text[],
              ${membership.status}, ${membership.joinedAt}, ${membership.joinedAt}, ${membership.joinedAt})
    `)
  }

  async listByUser(userId: string): Promise<readonly Membership[]> {
    const result = await this.database.execute(sql`
      select organization_id, user_id, roles, status, joined_at from memberships
       where user_id = ${userId} and status = 'active' order by joined_at, organization_id
    `)
    return (result.rows as unknown as MembershipRow[]).map(toMembership)
  }

  async listByOrganization(organizationId: string): Promise<readonly Membership[]> {
    const result = await this.database.execute(sql`
      select organization_id, user_id, roles, status, joined_at from memberships
       where organization_id = ${organizationId} order by user_id
    `)
    return (result.rows as unknown as MembershipRow[]).map(toMembership)
  }

  async findActive(organizationId: string, userId: string): Promise<Membership | null> {
    const result = await this.database.execute(sql`
      select organization_id, user_id, roles, status, joined_at from memberships
       where organization_id = ${organizationId} and user_id = ${userId} and status = 'active'
    `)
    const row = result.rows[0] as MembershipRow | undefined
    return row === undefined ? null : toMembership(row)
  }

  async findAny(organizationId: string, userId: string): Promise<Membership | null> {
    const result = await this.database.execute(sql`
      select organization_id, user_id, roles, status, joined_at from memberships
       where organization_id = ${organizationId} and user_id = ${userId}
    `)
    const row = result.rows[0] as MembershipRow | undefined
    return row === undefined ? null : toMembership(row)
  }

  async reactivate(
    organizationId: string,
    userId: string,
    roles: readonly OrganizationRole[],
    joinedAt: Date,
  ): Promise<boolean> {
    const result = await this.database.execute(sql`
      update memberships
         set status = 'active', roles = array[${sql.join(
           roles.map((role) => sql`${role}`),
           sql`, `,
         )}]::text[],
             joined_at = ${joinedAt}, removed_at = null, updated_at = ${joinedAt}
       where organization_id = ${organizationId} and user_id = ${userId} and status = 'removed'
      returning user_id
    `)
    return result.rows.length === 1
  }

  async updateRoles(
    organizationId: string,
    userId: string,
    roles: readonly OrganizationRole[],
  ): Promise<boolean> {
    const result = await this.database.execute(sql`
      update memberships
         set roles = array[${sql.join(
           roles.map((role) => sql`${role}`),
           sql`, `,
         )}]::text[],
             updated_at = now()
       where organization_id = ${organizationId} and user_id = ${userId} and status = 'active'
      returning user_id
    `)
    return result.rows.length === 1
  }

  async remove(organizationId: string, userId: string, removedAt: Date): Promise<boolean> {
    const result = await this.database.execute(sql`
      update memberships set status = 'removed', removed_at = ${removedAt}, updated_at = ${removedAt}
       where organization_id = ${organizationId} and user_id = ${userId} and status = 'active'
      returning user_id
    `)
    return result.rows.length === 1
  }
}
