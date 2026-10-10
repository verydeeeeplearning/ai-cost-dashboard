import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  integer,
  bigserial,
  timestamp,
  jsonb,
  primaryKey,
  foreignKey,
  uniqueIndex,
  index,
  check,
  type PgTableExtraConfigValue,
} from 'drizzle-orm/pg-core'
import type { DecisionFact } from '@/domain/enterprise/decision-fact'
import { organizations, users } from './identity'

export const enterpriseFactCheckpoints = pgTable(
  'enterprise_fact_checkpoints',
  {
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    dataMode: text('data_mode').notNull(),
    sourceId: text('source_id').notNull(),
    cursor: text('cursor'),
    watermark: timestamp('watermark', { withTimezone: true }),
    dataThrough: timestamp('data_through', { withTimezone: true }),
    generation: integer('generation').notNull().default(0),
    lastBatchId: uuid('last_batch_id'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (t): PgTableExtraConfigValue[] => [
    primaryKey({ columns: [t.organizationId, t.dataMode, t.sourceId] }),
    foreignKey({
      name: 'fk_fact_checkpoint_receipt',
      columns: [t.organizationId, t.dataMode, t.sourceId, t.lastBatchId],
      foreignColumns: [
        enterpriseFactBatches.organizationId,
        enterpriseFactBatches.dataMode,
        enterpriseFactBatches.sourceId,
        enterpriseFactBatches.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_fact_checkpoint_scope',
      sql`${t.dataMode} in ('demo','customer') and ${t.sourceId} ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$'`,
    ),
    check(
      'ck_fact_checkpoint_generation',
      sql`${t.generation}>=0 and (${t.lastBatchId} is null)=(${t.generation}=0)`,
    ),
    check(
      'ck_fact_checkpoint_cursor',
      sql`${t.cursor} is null or length(${t.cursor}) between 1 and 2048`,
    ),
  ],
)
export const enterpriseFactBatches = pgTable(
  'enterprise_fact_batches',
  {
    id: uuid('id').primaryKey(),
    sequence: bigserial('sequence', { mode: 'number' }).notNull(),
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    sourceId: text('source_id').notNull(),
    batchHash: text('batch_hash').notNull(),
    status: text('status').notNull(),
    generation: integer('generation').notNull(),
    acceptedCount: integer('accepted_count').notNull(),
    duplicateCount: integer('duplicate_count').notNull(),
    rejectedCount: integer('rejected_count').notNull(),
    inputCursor: text('input_cursor'),
    nextCursor: text('next_cursor'),
    watermark: timestamp('watermark', { withTimezone: true }),
    dataThrough: timestamp('data_through', { withTimezone: true }),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull(),
    actorUserId: uuid('actor_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    rejectionCode: text('rejection_code'),
    retryAfter: timestamp('retry_after', { withTimezone: true }),
    requestedThrough: timestamp('requested_through', { withTimezone: true }),
    manifest: jsonb('manifest').notNull(),
    quarantinedPayload: text('quarantined_payload'),
  },
  (t): PgTableExtraConfigValue[] => [
    uniqueIndex('ux_fact_batch_scope').on(t.organizationId, t.dataMode, t.sourceId, t.id),
    uniqueIndex('ux_fact_batch_request').on(
      t.organizationId,
      t.dataMode,
      t.sourceId,
      t.batchHash,
      t.status,
    ),
    uniqueIndex('ux_fact_batch_generation')
      .on(t.organizationId, t.dataMode, t.sourceId, t.generation)
      .where(sql`${t.status}='applied'`),
    index('ix_fact_batch_history').on(t.organizationId, t.dataMode, t.sourceId, t.sequence.desc()),
    foreignKey({
      name: 'fk_fact_batch_stream',
      columns: [t.organizationId, t.dataMode, t.sourceId],
      foreignColumns: [
        enterpriseFactCheckpoints.organizationId,
        enterpriseFactCheckpoints.dataMode,
        enterpriseFactCheckpoints.sourceId,
      ],
    }).onDelete('restrict'),
    check(
      'ck_fact_batch_counts',
      sql`${t.acceptedCount}>=0 and ${t.duplicateCount}>=0 and ${t.rejectedCount}>=0 and ${t.acceptedCount}+${t.duplicateCount}+${t.rejectedCount}<=500 and ${t.generation}>=0`,
    ),
    check(
      'ck_fact_batch_status',
      sql`(${t.status}='applied' and ${t.rejectionCode} is null and ${t.quarantinedPayload} is null and ${t.rejectedCount}=0) or (${t.status}='rejected' and ${t.rejectionCode} ~ '^[A-Z][A-Z0-9_]{0,99}$' and ${t.quarantinedPayload} is not null and ${t.acceptedCount}=0 and ${t.duplicateCount}=0)`,
    ),
    check(
      'ck_fact_batch_hash',
      sql`${t.batchHash} ~ '^[a-f0-9]{64}$' and jsonb_typeof(${t.manifest})='object'`,
    ),
    check(
      'ck_fact_batch_requested_through',
      sql`${t.requestedThrough} is null or (${t.requestedThrough} <= ${t.receivedAt} and (${t.watermark} is null or ${t.watermark} <= ${t.requestedThrough}) and (${t.dataThrough} is null or ${t.dataThrough} <= ${t.requestedThrough}))`,
    ),
  ],
)
export const enterpriseFactRecords = pgTable(
  'enterprise_fact_records',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    sourceId: text('source_id').notNull(),
    sourceRecordKey: text('source_record_key').notNull(),
    sourceRevision: text('source_revision').notNull(),
    identityHash: text('identity_hash').notNull(),
    parentIdentityHash: text('parent_identity_hash'),
    kind: text('kind').notNull(),
    serviceKey: text('service_key').notNull(),
    periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
    periodEnd: timestamp('period_end', { withTimezone: true }).notNull(),
    eventTime: timestamp('event_time', { withTimezone: true }).notNull(),
    observedAt: timestamp('observed_at', { withTimezone: true }).notNull(),
    payloadHash: text('payload_hash').notNull(),
    payload: jsonb('payload').$type<DecisionFact>().notNull(),
    batchId: uuid('batch_id').notNull(),
    ingestedAt: timestamp('ingested_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex('ux_fact_record_identity').on(
      t.organizationId,
      t.dataMode,
      t.sourceId,
      t.identityHash,
    ),
    index('ix_fact_record_logical_key').on(
      t.organizationId,
      t.dataMode,
      t.sourceId,
      t.sourceRecordKey,
    ),
    index('ix_fact_record_period').on(
      t.organizationId,
      t.dataMode,
      t.serviceKey,
      t.kind,
      t.periodStart,
    ),
    index('ix_fact_record_batch').on(t.organizationId, t.dataMode, t.sourceId, t.batchId),
    index('ix_fact_record_parent').on(
      t.organizationId,
      t.dataMode,
      t.sourceId,
      t.parentIdentityHash,
    ),
    foreignKey({
      name: 'fk_fact_record_batch',
      columns: [t.organizationId, t.dataMode, t.sourceId, t.batchId],
      foreignColumns: [
        enterpriseFactBatches.organizationId,
        enterpriseFactBatches.dataMode,
        enterpriseFactBatches.sourceId,
        enterpriseFactBatches.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_fact_record_hash',
      sql`${t.identityHash} ~ '^[a-f0-9]{64}$' and ${t.payloadHash} ~ '^[a-f0-9]{64}$' and (${t.parentIdentityHash} is null or ${t.parentIdentityHash} ~ '^[a-f0-9]{64}$')`,
    ),
    check(
      'ck_fact_record_period',
      sql`${t.periodEnd}>${t.periodStart} and ${t.observedAt}>=${t.eventTime} and ${t.ingestedAt}>=${t.observedAt}`,
    ),
    check(
      'ck_fact_record_kind',
      sql`${t.kind} in ('usage','billing','outcome','labor','resource','contract','budget','execution','revenue')`,
    ),
    check(
      'ck_fact_record_keys',
      sql`length(${t.sourceRecordKey}) between 1 and 512 and length(${t.sourceRevision}) between 1 and 512 and length(${t.serviceKey}) between 1 and 512 and jsonb_typeof(${t.payload})='object'`,
    ),
  ],
)
