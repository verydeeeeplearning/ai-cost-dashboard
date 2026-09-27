import { sql } from 'drizzle-orm'
import {
  check,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'
import { users } from './identity'

export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    actorUserId: uuid('actor_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    key: text('key').notNull(),
    route: text('route').notNull(),
    requestHash: text('request_hash').notNull(),
    status: text('status').notNull(),
    responseStatus: integer('response_status'),
    responseBody: jsonb('response_body'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ name: 'pk_idempotency_keys_actor_key', columns: [table.actorUserId, table.key] }),
    check('ck_idempotency_keys_key', sql`${table.key} ~ '^[A-Za-z0-9_-]{8,200}$'`),
    check('ck_idempotency_keys_request_hash', sql`${table.requestHash} ~ '^[0-9a-f]{64}$'`),
    check('ck_idempotency_keys_status', sql`${table.status} in ('in_progress','completed')`),
    check(
      'ck_idempotency_keys_response',
      sql`(${table.status} = 'completed') = (${table.responseStatus} is not null)`,
    ),
  ],
)
