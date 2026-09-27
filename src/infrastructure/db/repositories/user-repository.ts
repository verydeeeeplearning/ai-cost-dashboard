import { sql } from 'drizzle-orm'
import type { StoredUser, UserRepository } from '@/application/platform/ports/repositories'
import type { PlatformDatabase } from './platform-database'

interface UserRow {
  id: string
  clerk_user_id: string
  email: string | null
  display_name: string | null
  profile_synced_at: Date | string | null
  deleted_at: Date | string | null
}

function toUser(row: UserRow): StoredUser {
  return {
    id: row.id,
    clerkUserId: row.clerk_user_id,
    email: row.email,
    displayName: row.display_name,
    profileSyncedAt: row.profile_synced_at === null ? null : new Date(row.profile_synced_at),
    deletedAt: row.deleted_at === null ? null : new Date(row.deleted_at),
  }
}

export class DrizzleUserRepository implements UserRepository {
  constructor(private readonly database: PlatformDatabase) {}

  async findByClerkUserId(clerkUserId: string): Promise<StoredUser | null> {
    const result = await this.database.execute(sql`
      select id, clerk_user_id, email, display_name, profile_synced_at, deleted_at
        from users where clerk_user_id = ${clerkUserId}
    `)
    const row = result.rows[0] as UserRow | undefined
    return row === undefined ? null : toUser(row)
  }

  async insertIfAbsent(
    user: Pick<StoredUser, 'id' | 'clerkUserId' | 'email' | 'displayName'>,
  ): Promise<boolean> {
    const result = await this.database.execute(sql`
      insert into users (id, clerk_user_id, email, display_name)
      values (${user.id}, ${user.clerkUserId}, ${user.email}, ${user.displayName})
      on conflict (clerk_user_id) do nothing returning id
    `)
    return result.rows.length === 1
  }
}
