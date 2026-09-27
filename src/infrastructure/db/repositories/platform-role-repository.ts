import { sql } from 'drizzle-orm'
import type {
  PlatformRoleRepository,
  StoredPlatformRole,
} from '@/application/platform/ports/repositories'
import type { PlatformRole } from '@/domain/platform/access/roles'
import type { PlatformDatabase } from './platform-database'

interface PlatformRoleRow {
  user_id: string
  role: PlatformRole
  source: StoredPlatformRole['source']
  granted_by: string | null
  granted_at: Date | string
}

function toPlatformRole(row: PlatformRoleRow): StoredPlatformRole {
  return {
    userId: row.user_id,
    role: row.role,
    source: row.source,
    grantedBy: row.granted_by,
    grantedAt: new Date(row.granted_at),
  }
}

export class DrizzlePlatformRoleRepository implements PlatformRoleRepository {
  constructor(private readonly database: PlatformDatabase) {}

  async listByUser(userId: string): Promise<readonly StoredPlatformRole[]> {
    const result = await this.database.execute(sql`
      select user_id, role, source, granted_by, granted_at from platform_roles
       where user_id = ${userId} order by role
    `)
    return (result.rows as unknown as PlatformRoleRow[]).map(toPlatformRole)
  }

  async grant(
    userId: string,
    role: PlatformRole,
    source: StoredPlatformRole['source'],
    grantedBy: string | null,
    grantedAt: Date,
  ): Promise<void> {
    await this.database.execute(sql`
      insert into platform_roles (user_id, role, source, granted_by, granted_at)
      values (${userId}, ${role}, ${source}, ${grantedBy}, ${grantedAt})
      on conflict (user_id, role) do nothing
    `)
  }

  async revoke(
    userId: string,
    role: PlatformRole,
    source: StoredPlatformRole['source'],
  ): Promise<void> {
    await this.database.execute(sql`
      delete from platform_roles where user_id = ${userId} and role = ${role} and source = ${source}
    `)
  }
}
