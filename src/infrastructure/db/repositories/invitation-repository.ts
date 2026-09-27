import { sql } from 'drizzle-orm'
import type {
  InvitationRepository,
  StoredInvitation,
} from '@/application/platform/ports/repositories'
import type { OrganizationRole } from '@/domain/platform/access/roles'
import type { Invitation } from '@/domain/platform/organizations/invitation'
import type { PlatformDatabase } from './platform-database'

interface InvitationRow {
  id: string
  organization_id: string
  email: string | null
  roles: string[]
  status: Invitation['status']
  invited_by: string
  created_at: Date | string
  expires_at: Date | string
}

function toInvitation(row: InvitationRow): StoredInvitation {
  return {
    id: row.id,
    organizationId: row.organization_id,
    email: row.email,
    roles: row.roles as OrganizationRole[],
    status: row.status,
    invitedBy: row.invited_by,
    createdAt: new Date(row.created_at),
    expiresAt: new Date(row.expires_at),
  }
}

export class DrizzleInvitationRepository implements InvitationRepository {
  constructor(private readonly database: PlatformDatabase) {}

  async findById(id: string): Promise<StoredInvitation | null> {
    const result = await this.database.execute(sql`
      select id, organization_id, email, roles, status, invited_by, created_at, expires_at
        from invitations where id = ${id}
    `)
    const row = result.rows[0] as InvitationRow | undefined
    return row === undefined ? null : toInvitation(row)
  }

  async listByOrganization(organizationId: string): Promise<readonly StoredInvitation[]> {
    const result = await this.database.execute(sql`
      select id, organization_id, email, roles, status, invited_by, created_at, expires_at
        from invitations where organization_id = ${organizationId} order by created_at, id
    `)
    return (result.rows as unknown as InvitationRow[]).map(toInvitation)
  }

  async listPendingByEmail(email: string): Promise<readonly StoredInvitation[]> {
    const result = await this.database.execute(sql`
      select id, organization_id, email, roles, status, invited_by, created_at, expires_at from invitations
       where email = ${email} and status = 'pending' order by created_at, id
    `)
    return (result.rows as unknown as InvitationRow[]).map(toInvitation)
  }

  async findInOrganizations(
    id: string,
    organizationIds: readonly string[],
  ): Promise<StoredInvitation | null> {
    if (organizationIds.length === 0) return null
    const result = await this.database.execute(sql`
      select id, organization_id, email, roles, status, invited_by, created_at, expires_at from invitations
       where id = ${id} and organization_id in ${sql`(${sql.join(
         organizationIds.map((value) => sql`${value}`),
         sql`, `,
       )})`}
    `)
    const row = result.rows[0] as InvitationRow | undefined
    return row === undefined ? null : toInvitation(row)
  }

  async findPending(organizationId: string, email: string): Promise<StoredInvitation | null> {
    const result = await this.database.execute(sql`
      select id, organization_id, email, roles, status, invited_by, created_at, expires_at from invitations
       where organization_id = ${organizationId} and email = ${email} and status = 'pending'
    `)
    const row = result.rows[0] as InvitationRow | undefined
    return row === undefined ? null : toInvitation(row)
  }

  async insert(input: {
    id: string
    organizationId: string
    email: string
    roles: readonly OrganizationRole[]
    invitedBy: string
    createdAt: Date
    expiresAt: Date
  }): Promise<void> {
    await this.database.execute(sql`
      insert into invitations
        (id, organization_id, email, roles, status, invited_by, created_at, expires_at)
      values (${input.id}, ${input.organizationId}, ${input.email},
              array[${sql.join(
                input.roles.map((role) => sql`${role}`),
                sql`, `,
              )}]::text[],
              'pending', ${input.invitedBy}, ${input.createdAt}, ${input.expiresAt})
    `)
  }

  async setStatus(
    id: string,
    status: Exclude<Invitation['status'], 'pending'>,
    respondedBy: string,
    respondedAt: Date,
  ): Promise<boolean> {
    const result = await this.database.execute(sql`
      update invitations set status = ${status}, responded_by = ${respondedBy}, responded_at = ${respondedAt}
       where id = ${id} and status = 'pending'
      returning id
    `)
    return result.rows.length === 1
  }

  async revokeForDeletedAccount(id: string): Promise<boolean> {
    const result = await this.database.execute(sql`
      update invitations set status = 'revoked', email = null
       where id = ${id} and status = 'pending'
      returning id
    `)
    return result.rows.length === 1
  }
}
