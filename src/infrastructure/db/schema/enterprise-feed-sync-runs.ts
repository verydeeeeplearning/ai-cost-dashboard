import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  bigserial,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
  check,
} from 'drizzle-orm/pg-core'
import { organizations, users } from './identity'

export const enterpriseFeedSyncRuns = pgTable(
  'enterprise_feed_sync_runs',
  {
    id: uuid('id').primaryKey(),
    sequence: bigserial('sequence', { mode: 'number' }).notNull(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    dataMode: text('data_mode').notNull(),
    commandId: uuid('command_id').notNull(),
    requestedBy: uuid('requested_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    requestHash: text('request_hash').notNull(),
    through: timestamp('through', { withTimezone: true }).notNull(),
    retryFailed: boolean('retry_failed').notNull(),
    generatorVersion: text('generator_version').notNull(),
    policyVersion: text('policy_version').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    state: text('state').notNull(),
    attempt: integer('attempt').notNull(),
    leaseGeneration: integer('lease_generation').notNull(),
    leaseOwner: uuid('lease_owner'),
    leaseUntil: timestamp('lease_until', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    outcome: text('outcome'),
    receiptIds: jsonb('receipt_ids').$type<readonly string[]>().notNull(),
    errorCode: text('error_code'),
  },
  (t) => [
    uniqueIndex('ux_feed_sync_command').on(
      t.organizationId,
      t.dataMode,
      t.requestedBy,
      t.commandId,
    ),
    uniqueIndex('ux_feed_sync_active')
      .on(t.organizationId, t.dataMode)
      .where(sql`${t.state} in ('queued','running')`),
    index('ix_feed_sync_latest').on(t.organizationId, t.dataMode, t.sequence.desc()),
    check(
      'ck_feed_sync_scope',
      sql`${t.dataMode}='demo' and ${t.requestHash} ~ '^[a-f0-9]{64}$' and length(${t.generatorVersion}) between 1 and 200 and length(${t.policyVersion}) between 1 and 200`,
    ),
    check(
      'ck_feed_sync_state',
      sql`${t.state} in ('queued','running','completed','failed') and ${t.attempt} between 0 and 3 and ${t.leaseGeneration}=${t.attempt} and ${t.updatedAt}>=${t.createdAt}`,
    ),
    check(
      'ck_feed_sync_lifecycle',
      sql`(${t.state}='queued' and ${t.attempt}=0 and ${t.leaseOwner} is null and ${t.leaseUntil} is null and ${t.finishedAt} is null and ${t.outcome} is null and ${t.errorCode} is null) or (${t.state}='running' and ${t.attempt}>0 and ${t.leaseOwner} is not null and ${t.leaseUntil}>${t.updatedAt} and ${t.finishedAt} is null and ${t.outcome} is null and ${t.errorCode} is null) or (${t.state}='completed' and ${t.attempt}>0 and ${t.leaseOwner} is null and ${t.leaseUntil} is null and ${t.finishedAt}=${t.updatedAt} and ${t.outcome} in ('checked','backlog','source_error') and ${t.errorCode} is null) or (${t.state}='failed' and ${t.attempt}>0 and ${t.leaseOwner} is null and ${t.leaseUntil} is null and ${t.finishedAt}=${t.updatedAt} and ${t.outcome} is null and ${t.errorCode}='FEED_SYNC_FAILED')`,
    ),
    check(
      'ck_feed_sync_receipts',
      sql`jsonb_typeof(${t.receiptIds})='array' and jsonb_array_length(${t.receiptIds})<=16 and (${t.state}='completed' or ${t.receiptIds}='[]'::jsonb)`,
    ),
    check(
      'ck_feed_sync_nullable_state',
      sql`(${t.leaseOwner} is null)=(${t.leaseUntil} is null) and (${t.state}='running')=(${t.leaseOwner} is not null) and (${t.state} in ('completed','failed'))=(${t.finishedAt} is not null) and (${t.state}='completed')=(${t.outcome} is not null) and (${t.state}='failed')=(${t.errorCode} is not null)`,
    ),
  ],
)
