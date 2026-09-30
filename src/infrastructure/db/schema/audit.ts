import { sql } from 'drizzle-orm'
import { bigint, check, index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { organizations, users } from './identity'

/** 감사 행은 트리거가 수정, 삭제, 전체 삭제를 거부한다. */
export const auditEvents = pgTable(
  'audit_events',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    organizationId: uuid('organization_id').references(() => organizations.id, {
      onDelete: 'restrict',
    }),
    actorKind: text('actor_kind').notNull(),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'restrict' }),
    actorSource: text('actor_source'),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id').notNull(),
    requestId: text('request_id').notNull(),
    beforeRevisionId: uuid('before_revision_id'),
    afterRevisionId: uuid('after_revision_id'),
    reason: text('reason'),
    details: jsonb('details').notNull().default({}),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('ix_audit_events_org_time').on(
      table.organizationId,
      table.occurredAt.desc(),
      table.id.desc(),
    ),
    index('ix_audit_events_org_action').on(
      table.organizationId,
      table.action,
      table.occurredAt.desc(),
    ),
    check(
      'ck_audit_events_actor',
      sql`(${table.actorKind} = 'user' and ${table.actorUserId} is not null and ${table.actorSource} is null) or (${table.actorKind} = 'system' and ${table.actorUserId} is null and ${table.actorSource} in ('clerk_webhook','reference_seed','auto_publish_policy','catalog_cron'))`,
    ),
    check(
      'ck_audit_events_reason',
      sql`${table.reason} is null or char_length(${table.reason}) between 1 and 500`,
    ),
  ],
)
