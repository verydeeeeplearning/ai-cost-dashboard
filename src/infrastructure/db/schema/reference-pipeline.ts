import { sql } from 'drizzle-orm'
import { check, index, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { ingestionRuns } from './ingestion'
import { users } from './identity'

export const sourcePipelinePolicies = pgTable(
  'source_pipeline_policies',
  {
    sourceKey: text('source_key').primaryKey(),
    policy: jsonb('policy').notNull(),
    reviewedBy: uuid('reviewed_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    check(
      'ck_source_pipeline_policy',
      sql`jsonb_typeof(${t.policy})='object' and ${t.policy}->>'sourceKey'=${t.sourceKey}`,
    ),
  ],
)

export const pipelineExecutions = pgTable(
  'pipeline_executions',
  {
    runId: uuid('run_id')
      .primaryKey()
      .references(() => ingestionRuns.id, { onDelete: 'restrict' }),
    sourceId: uuid('source_id').notNull(),
    stage: text('stage').notNull(),
    status: text('status').notNull(),
    payload: jsonb('payload').notNull(),
    leaseToken: uuid('lease_token'),
    leaseUntil: timestamp('lease_until', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    index('ix_pipeline_source_updated').on(t.sourceId, t.updatedAt),
    check(
      'ck_pipeline_stage',
      sql`${t.stage} in ('collection','validation','publication','manifest','complete')`,
    ),
    check(
      'ck_pipeline_status',
      sql`${t.status} in ('pending','running','retry','held','completed')`,
    ),
    check('ck_pipeline_lease', sql`(${t.leaseToken} is null)=(${t.leaseUntil} is null)`),
    check('ck_pipeline_payload', sql`jsonb_typeof(${t.payload})='object'`),
  ],
)

export const publishedDataManifests = pgTable(
  'published_data_manifests',
  {
    snapshotId: uuid('snapshot_id').primaryKey(),
    contentHash: text('content_hash').notNull(),
    content: jsonb('content').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    check('ck_published_data_hash', sql`${t.contentHash} ~ '^[a-f0-9]{64}$'`),
    check(
      'ck_published_data_content',
      sql`jsonb_typeof(${t.content})='object' and ${t.content}->>'snapshotId'=${t.snapshotId}::text`,
    ),
  ],
)

export const publishedDataHead = pgTable(
  'published_data_head',
  {
    key: text('key').primaryKey(),
    snapshotId: uuid('snapshot_id')
      .notNull()
      .references(() => publishedDataManifests.snapshotId, { onDelete: 'restrict' }),
    generation: integer('generation').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (t) => [check('ck_published_data_head', sql`${t.key}='public' and ${t.generation}>0`)],
)

export const referencePipelineEvents = pgTable(
  'reference_pipeline_events',
  {
    id: uuid('id').primaryKey(),
    runId: uuid('run_id').references(() => ingestionRuns.id, { onDelete: 'restrict' }),
    requestId: text('request_id').notNull(),
    code: text('code').notNull(),
    details: jsonb('details').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('ix_reference_pipeline_events_run').on(t.runId, t.createdAt)],
)
