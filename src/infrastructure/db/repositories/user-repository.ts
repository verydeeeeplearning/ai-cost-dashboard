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
  constructor(
    private readonly database: PlatformDatabase,
    private readonly inTransaction = false,
  ) {}

  async findById(id: string, lockForUpdate = false): Promise<StoredUser | null> {
    if (lockForUpdate && !this.inTransaction)
      throw new Error('사용자 행 잠금은 트랜잭션 안에서만 사용할 수 있다.')
    const result = await this.database.execute(sql`
      select id, clerk_user_id, email, display_name, profile_synced_at, deleted_at
        from users where id = ${id} ${lockForUpdate ? sql`for no key update` : sql``}
    `)
    const row = result.rows[0] as UserRow | undefined
    return row === undefined ? null : toUser(row)
  }

  async findByEmail(email: string): Promise<StoredUser | null> {
    const result = await this.database.execute(sql`
      select id, clerk_user_id, email, display_name, profile_synced_at, deleted_at
        from users where email = ${email} and deleted_at is null limit 1
    `)
    const row = result.rows[0] as UserRow | undefined
    return row === undefined ? null : toUser(row)
  }

  async listByEmail(email: string): Promise<readonly StoredUser[]> {
    const result = await this.database.execute(sql`
      select id, clerk_user_id, email, display_name, profile_synced_at, deleted_at
        from users where email = ${email} and deleted_at is null order by id
    `)
    return (result.rows as unknown as UserRow[]).map(toUser)
  }

  async findByClerkUserId(clerkUserId: string): Promise<StoredUser | null> {
    const result = await this.database.execute(sql`
      select id, clerk_user_id, email, display_name, profile_synced_at, deleted_at
        from users where clerk_user_id = ${clerkUserId}
    `)
    const row = result.rows[0] as UserRow | undefined
    return row === undefined ? null : toUser(row)
  }

  async insertIfAbsent(
    user: Pick<StoredUser, 'id' | 'clerkUserId' | 'email' | 'displayName'> & {
      readonly profileSyncedAt?: Date
    },
  ): Promise<boolean> {
    const result = await this.database.execute(sql`
      insert into users (id, clerk_user_id, email, display_name, profile_synced_at)
      values (${user.id}, ${user.clerkUserId}, ${user.email}, ${user.displayName}, ${user.profileSyncedAt ?? null})
      on conflict (clerk_user_id) do nothing returning id
    `)
    return result.rows.length === 1
  }

  async updateProfile(
    id: string,
    email: string | null,
    displayName: string | null,
    syncedAt: Date,
  ): Promise<void> {
    await this.database.execute(sql`
      update users set email = ${email}, display_name = ${displayName},
             profile_synced_at = ${syncedAt}, updated_at = ${syncedAt}
       where id = ${id} and deleted_at is null
    `)
  }

  async deleteProfile(id: string, deletedAt: Date): Promise<boolean> {
    const result = await this.database.execute(sql`
      update users set email = null, display_name = null, deleted_at = ${deletedAt},
             updated_at = ${deletedAt}
       where id = ${id} and deleted_at is null
      returning id
    `)
    return result.rows.length === 1
  }
}
