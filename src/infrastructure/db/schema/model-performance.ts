import { sql } from 'drizzle-orm'
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { organizations, users } from './identity'
import { catalogSources, referenceRevisions } from './publication'
import { ingestionRuns } from './ingestion'

const scopeColumns = () => ({
  scopeKey: text('scope_key').notNull(),
  organizationId: uuid('organization_id').references(() => organizations.id, {
    onDelete: 'restrict',
  }),
})
/** 성능 자료의 고정 개정·수집 실행·검토 내용을 보존한다. 가격 릴리스와 독립적이다. */
export const modelPerformancePublications = pgTable(
  'model_performance_publications',
  {
    id: uuid('id').primaryKey(),
    snapshotId: text('snapshot_id').notNull(),
    ...scopeColumns(),
    sourceId: uuid('source_id').notNull(),
    revisionId: uuid('revision_id').notNull(),
    runId: uuid('run_id').notNull(),
    candidateIds: uuid('candidate_ids').array().notNull(),
    /** 검토한 후보 ID·내용 해시와 제외 이유를 재검증할 근거다. */
    review: jsonb('review').notNull().default({}),
    validationHash: text('validation_hash').notNull(),
    reviewedBy: uuid('reviewed_by').references(() => users.id, { onDelete: 'restrict' }),
    publishedBy: uuid('published_by').references(() => users.id, { onDelete: 'restrict' }),
    publishedAt: timestamp('published_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('ux_model_performance_publication_scope_source').on(
      table.scopeKey,
      table.sourceId,
      table.id,
    ),
    uniqueIndex('ux_model_performance_snapshot').on(
      table.scopeKey,
      table.sourceId,
      table.snapshotId,
    ),
    uniqueIndex('ux_model_performance_revision').on(
      table.scopeKey,
      table.sourceId,
      table.revisionId,
    ),
    index('ix_model_performance_published').on(table.scopeKey, table.sourceId, table.publishedAt),
    foreignKey({
      name: 'fk_model_performance_publication_source',
      columns: [table.sourceId, table.scopeKey],
      foreignColumns: [catalogSources.id, catalogSources.scopeKey],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_model_performance_publication_revision',
      columns: [table.revisionId, table.scopeKey],
      foreignColumns: [referenceRevisions.id, referenceRevisions.scopeKey],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_model_performance_publication_run',
      columns: [table.runId, table.scopeKey],
      foreignColumns: [ingestionRuns.id, ingestionRuns.scopeKey],
    }).onDelete('restrict'),
    check(
      'ck_model_performance_publication_scope',
      sql`(${table.organizationId} is null and ${table.scopeKey}='public') or (${table.organizationId} is not null and ${table.scopeKey}='org:' || ${table.organizationId}::text)`,
    ),
    check(
      'ck_model_performance_publisher',
      sql`(${table.reviewedBy} is not null and ${table.publishedBy} is not null) or (${table.scopeKey}='public' and ${table.reviewedBy} is null and ${table.publishedBy} is null and coalesce(${table.review}->>'actorSource'='auto_publish_policy',false))`,
    ),
    check(
      'ck_model_performance_publication_documents',
      sql`char_length(${table.snapshotId}) between 1 and 200 and ${table.validationHash} ~ '^[a-f0-9]{64}$' and jsonb_typeof(${table.review})='object' and cardinality(${table.candidateIds}) > 0`,
    ),
  ],
)

/** 최초 발행 철회는 대체 자료 없이 현재 없음으로 전환할 수 있다. */
export const modelPerformanceHeads = pgTable(
  'model_performance_heads',
  {
    ...scopeColumns(),
    sourceId: uuid('source_id').notNull(),
    currentPublicationId: uuid('current_publication_id'),
    generation: integer('generation').notNull(),
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'restrict' }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.scopeKey, table.sourceId] }),
    foreignKey({
      name: 'fk_model_performance_head_source',
      columns: [table.sourceId, table.scopeKey],
      foreignColumns: [catalogSources.id, catalogSources.scopeKey],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_model_performance_head_publication',
      columns: [table.scopeKey, table.sourceId, table.currentPublicationId],
      foreignColumns: [
        modelPerformancePublications.scopeKey,
        modelPerformancePublications.sourceId,
        modelPerformancePublications.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_model_performance_head_scope',
      sql`(${table.organizationId} is null and ${table.scopeKey}='public') or (${table.organizationId} is not null and ${table.scopeKey}='org:' || ${table.organizationId}::text)`,
    ),
    check('ck_model_performance_head_generation', sql`${table.generation} > 0`),
  ],
)

/** 철회는 발행 원문을 수정하지 않고 별도 이력으로 기록한다. */
export const modelPerformanceWithdrawals = pgTable(
  'model_performance_withdrawals',
  {
    publicationId: uuid('publication_id').primaryKey(),
    ...scopeColumns(),
    sourceId: uuid('source_id').notNull(),
    reason: text('reason').notNull(),
    withdrawnBy: uuid('withdrawn_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    withdrawnAt: timestamp('withdrawn_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'fk_model_performance_withdrawal_publication',
      columns: [table.scopeKey, table.sourceId, table.publicationId],
      foreignColumns: [
        modelPerformancePublications.scopeKey,
        modelPerformancePublications.sourceId,
        modelPerformancePublications.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_model_performance_withdrawal_scope',
      sql`(${table.organizationId} is null and ${table.scopeKey}='public') or (${table.organizationId} is not null and ${table.scopeKey}='org:' || ${table.organizationId}::text)`,
    ),
    check(
      'ck_model_performance_withdrawal_reason',
      sql`char_length(${table.reason}) between 1 and 500`,
    ),
  ],
)
