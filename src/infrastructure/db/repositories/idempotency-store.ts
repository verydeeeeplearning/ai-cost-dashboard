import { sql } from 'drizzle-orm'
import type {
  IdempotencyRecord,
  IdempotencyStore,
} from '@/application/platform/ports/idempotency-store'
import type { PlatformDatabase } from './platform-database'

interface IdempotencyRow {
  actor_user_id: string
  key: string
  route: string
  request_hash: string
  status: IdempotencyRecord['status']
  response_status: number | null
  response_body: unknown | null
  created_at: Date | string
  expires_at: Date | string
}

function toIdempotencyRecord(row: IdempotencyRow): IdempotencyRecord {
  return {
    actorUserId: row.actor_user_id,
    key: row.key,
    route: row.route,
    requestHash: row.request_hash,
    status: row.status,
    responseStatus: row.response_status,
    responseBody: row.response_body,
    createdAt: new Date(row.created_at),
    expiresAt: new Date(row.expires_at),
  }
}

export class DrizzleIdempotencyStore implements IdempotencyStore {
  constructor(private readonly database: PlatformDatabase) {}

  async reserve(record: IdempotencyRecord, now: Date): Promise<IdempotencyRecord | null> {
    await this.database.execute(sql`
      delete from idempotency_keys where ctid in
        (select ctid from idempotency_keys where expires_at <= ${now}
          order by case when actor_user_id = ${record.actorUserId} and key = ${record.key}
                        then 0 else 1 end, expires_at limit 100)
    `)
    const inserted = await this.database.execute(sql`
      insert into idempotency_keys
        (actor_user_id, key, route, request_hash, status, response_status, response_body,
         created_at, expires_at)
      values (${record.actorUserId}, ${record.key}, ${record.route}, ${record.requestHash},
              'in_progress', null, null, ${record.createdAt}, ${record.expiresAt})
      on conflict (actor_user_id, key) do nothing returning key
    `)
    if (inserted.rows.length > 0) return null
    const existing = await this.database.execute(sql`
      select actor_user_id, key, route, request_hash, status, response_status, response_body,
             created_at, expires_at from idempotency_keys
       where actor_user_id = ${record.actorUserId} and key = ${record.key}
    `)
    const row = existing.rows[0] as IdempotencyRow | undefined
    if (row === undefined) throw new Error('멱등 키 충돌 뒤 기록을 찾을 수 없다.')
    return toIdempotencyRecord(row)
  }

  async takeOver(record: IdempotencyRecord, staleBefore: Date): Promise<boolean> {
    const result = await this.database.execute(sql`
      update idempotency_keys
         set created_at = ${record.createdAt}, expires_at = ${record.expiresAt}
       where actor_user_id = ${record.actorUserId} and key = ${record.key}
         and status = 'in_progress' and created_at < ${staleBefore}
         and route = ${record.route} and request_hash = ${record.requestHash}
      returning key
    `)
    return result.rows.length === 1
  }

  async complete(
    actorUserId: string,
    key: string,
    claimedAt: Date,
    status: number,
    body: unknown,
  ): Promise<boolean> {
    const result = await this.database.execute(sql`
      update idempotency_keys
         set status = 'completed', response_status = ${status},
             response_body = ${JSON.stringify(body)}::jsonb
       where actor_user_id = ${actorUserId} and key = ${key}
         and created_at = ${claimedAt} and status = 'in_progress'
      returning key
    `)
    return result.rows.length === 1
  }

  async release(actorUserId: string, key: string, claimedAt: Date): Promise<void> {
    await this.database.execute(sql`
      delete from idempotency_keys
       where actor_user_id = ${actorUserId} and key = ${key}
         and created_at = ${claimedAt} and status = 'in_progress'
    `)
  }
}
