import { sql } from 'drizzle-orm'
import {
  check,
  customType,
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
import { referenceReleases } from './reference'

/** 원문 바이트다. 드라이버는 Uint8Array로 주고받는다. */
const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({
  dataType: () => 'bytea',
})

/** 범위 키와 조직 ID다. 공개 행은 조직 ID가 null이고, 조직 행은 'org:<조직 ID>'다. */
const scopeColumns = () => ({
  scopeKey: text('scope_key').notNull(),
  organizationId: uuid('organization_id').references(() => organizations.id, {
    onDelete: 'restrict',
  }),
})

const scopeCheck = (name: string, scopeKey: unknown, organizationId: unknown) =>
  check(
    name,
    sql`(${organizationId} is null and ${scopeKey} = 'public') or (${organizationId} is not null and ${scopeKey} = 'org:' || ${organizationId}::text)`,
  )

/** 수집 실행이다. 상태, 커서, 개수, lease만 바꿀 수 있고, 출처와 범위는 실행 뒤 바꾸지 않는다. */
export const ingestionRuns = pgTable(
  'ingestion_runs',
  {
    id: uuid('id').primaryKey(),
    sourceId: uuid('source_id').notNull(),
    ...scopeColumns(),
    trigger: text('trigger').notNull(),
    scheduledSlot: text('scheduled_slot'),
    dedupKey: text('dedup_key').notNull(),
    parserVersion: text('parser_version').notNull(),
    modelMappingAliasIds: uuid('model_mapping_alias_ids').array(),
    modelMappingReleaseId: text('model_mapping_release_id').references(() => referenceReleases.id, {
      onDelete: 'restrict',
    }),
    status: text('status').notNull(),
    cursor: jsonb('cursor'),
    pageCount: integer('page_count').notNull().default(0),
    recordCount: integer('record_count').notNull().default(0),
    attemptCount: integer('attempt_count').notNull().default(0),
    leaseToken: uuid('lease_token'),
    leaseUntil: timestamp('lease_until', { withTimezone: true }),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    lastErrorCode: text('last_error_code'),
    requestId: text('request_id').notNull(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('ux_ingestion_runs_id_scope').on(table.id, table.scopeKey),
    uniqueIndex('ux_ingestion_runs_dedup').on(table.dedupKey),
    index('ix_ingestion_runs_scope_created').on(table.scopeKey, table.createdAt, table.id),
    foreignKey({
      name: 'fk_ingestion_runs_source_scope',
      columns: [table.sourceId, table.scopeKey],
      foreignColumns: [catalogSources.id, catalogSources.scopeKey],
    }).onDelete('restrict'),
    scopeCheck('ck_ingestion_runs_scope', table.scopeKey, table.organizationId),
    check(
      'ck_ingestion_runs_trigger',
      sql`${table.trigger} in ('manual_import','manual','schedule','resume')`,
    ),
    check(
      'ck_ingestion_runs_status',
      sql`${table.status} in ('pending','running','completed','partial','failed')`,
    ),
    check(
      'ck_ingestion_runs_counts',
      sql`${table.pageCount} >= 0 and ${table.recordCount} >= 0 and ${table.attemptCount} >= 0`,
    ),
    check('ck_ingestion_runs_dedup', sql`char_length(${table.dedupKey}) between 1 and 200`),
    check('ck_ingestion_runs_request', sql`char_length(${table.requestId}) between 1 and 200`),
    check(
      'ck_ingestion_runs_lease',
      sql`(${table.leaseToken} is null) = (${table.leaseUntil} is null)`,
    ),
    check(
      'ck_ingestion_runs_finished',
      sql`(${table.status} in ('completed','partial','failed')) = (${table.finishedAt} is not null)`,
    ),
  ],
)

export const sourceEvidenceBlobs = pgTable(
  'source_evidence_blobs',
  {
    scopeKey: text('scope_key').notNull(),
    rawHash: text('raw_hash').notNull(),
    rawBytes: bytea('raw_bytes').notNull(),
    byteLength: integer('byte_length').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.scopeKey, table.rawHash] }),
    check(
      'ck_source_evidence_blob_bytes',
      sql`${table.byteLength} between 0 and 8388608 and octet_length(${table.rawBytes})=${table.byteLength} and encode(sha256(${table.rawBytes}),'hex')=${table.rawHash}`,
    ),
  ],
)

/** 기존 원문은 보존하고, 새 원문은 범위·해시로 중복 없이 저장합니다. */
export const sourceEvidence = pgTable(
  'source_evidence',
  {
    id: uuid('id').primaryKey(),
    sourceId: uuid('source_id').notNull(),
    runId: uuid('run_id').notNull(),
    ...scopeColumns(),
    sourceUrl: text('source_url').notNull(),
    pageIndex: integer('page_index').notNull(),
    rawHash: text('raw_hash').notNull(),
    rawBytes: bytea('raw_bytes'),
    rawBlobHash: text('raw_blob_hash'),
    byteLength: integer('byte_length').notNull(),
    contentType: text('content_type').notNull(),
    observedAt: timestamp('observed_at', { withTimezone: true }).notNull(),
    parserVersion: text('parser_version').notNull(),
    safeResponseMetadata: jsonb('safe_response_metadata').notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('ux_source_evidence_id_scope').on(table.id, table.scopeKey),
    uniqueIndex('ux_source_evidence_page').on(table.runId, table.pageIndex, table.rawHash),
    foreignKey({
      name: 'fk_source_evidence_blob',
      columns: [table.scopeKey, table.rawBlobHash],
      foreignColumns: [sourceEvidenceBlobs.scopeKey, sourceEvidenceBlobs.rawHash],
    }).onDelete('restrict'),
    check(
      'ck_source_evidence_blob_reference',
      sql`(${table.rawBytes} is not null and ${table.rawBlobHash} is null) or (${table.rawBytes} is null and ${table.rawBlobHash}=${table.rawHash} and ${table.rawBlobHash} is not null)`,
    ),
    index('ix_source_evidence_scope_hash').on(table.scopeKey, table.rawHash),
    foreignKey({
      name: 'fk_source_evidence_run_scope',
      columns: [table.runId, table.scopeKey],
      foreignColumns: [ingestionRuns.id, ingestionRuns.scopeKey],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_source_evidence_source_scope',
      columns: [table.sourceId, table.scopeKey],
      foreignColumns: [catalogSources.id, catalogSources.scopeKey],
    }).onDelete('restrict'),
    scopeCheck('ck_source_evidence_scope', table.scopeKey, table.organizationId),
    check('ck_source_evidence_hash', sql`${table.rawHash} ~ '^[a-f0-9]{64}$'`),
    check(
      'ck_source_evidence_bytes',
      // 절대 한도는 8MiB다. 5MiB를 넘는 원문은 models.dev 모델 JSON만 DB 트리거로 허용한다.
      sql`${table.byteLength} between 0 and 8388608 and octet_length(${table.rawBytes}) = ${table.byteLength} and encode(sha256(${table.rawBytes}), 'hex') = ${table.rawHash}`,
    ),
    check(
      'ck_source_evidence_url',
      sql`${table.sourceUrl} ~ '^https://[^?#@[:space:]]+$' or ${table.sourceUrl} ~ '^upload:[^/[:cntrl:]]{1,200}$'`,
    ),
    check(
      'ck_source_evidence_content_type',
      sql`${table.contentType} in ('text/csv','application/json','text/plain','text/html','application/zip')`,
    ),
    check('ck_source_evidence_page', sql`${table.pageIndex} >= 0`),
    check(
      'ck_source_evidence_metadata',
      sql`jsonb_typeof(${table.safeResponseMetadata}) = 'object' and (${table.safeResponseMetadata} - array['etag','lastModified','status','contentType']) = '{}'::jsonb`,
    ),
  ],
)

/**
 * 정규화한 후보다. 상태만 바꿀 수 있고, 원본 내용과 해시는 바꾸지 않는다. 같은 실행 안의 같은 내용만 중복으로 보며,
 * 다른 실행의 같은 행은 그 실행의 원문 근거를 가진 새 후보다. 같은 파일의 중복은 실행의 중복 키가 막는다.
 */
export const stagedRecords = pgTable(
  'staged_records',
  {
    id: uuid('id').primaryKey(),
    sourceId: uuid('source_id').notNull(),
    runId: uuid('run_id').notNull(),
    evidenceId: uuid('evidence_id').notNull(),
    ...scopeColumns(),
    kind: text('kind').notNull(),
    logicalKey: text('logical_key').notNull(),
    contentHash: text('content_hash').notNull(),
    payload: jsonb('payload').notNull(),
    issues: jsonb('issues').notNull().default([]),
    rowLocation: text('row_location').notNull(),
    state: text('state').notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('ux_staged_records_id_scope').on(table.id, table.scopeKey),
    uniqueIndex('ux_staged_records_content').on(
      table.scopeKey,
      table.sourceId,
      table.runId,
      table.kind,
      table.logicalKey,
      table.contentHash,
    ),
    index('ix_staged_records_run').on(table.runId, table.id),
    foreignKey({
      name: 'fk_staged_records_evidence_scope',
      columns: [table.evidenceId, table.scopeKey],
      foreignColumns: [sourceEvidence.id, sourceEvidence.scopeKey],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_staged_records_run_scope',
      columns: [table.runId, table.scopeKey],
      foreignColumns: [ingestionRuns.id, ingestionRuns.scopeKey],
    }).onDelete('restrict'),
    scopeCheck('ck_staged_records_scope', table.scopeKey, table.organizationId),
    check(
      'ck_staged_records_kind',
      sql`${table.kind} in ('model','model_performance','price','infrastructure','throughput','fx')`,
    ),
    check('ck_staged_records_hash', sql`${table.contentHash} ~ '^[a-f0-9]{64}$'`),
    check('ck_staged_records_key', sql`char_length(${table.logicalKey}) between 1 and 200`),
    check(
      'ck_staged_records_documents',
      sql`jsonb_typeof(${table.payload}) = 'object' and jsonb_typeof(${table.issues}) = 'array'`,
    ),
    check('ck_staged_records_state', sql`${table.state} in ('pending','included','rejected')`),
    check('ck_staged_records_location', sql`char_length(${table.rowLocation}) between 1 and 200`),
  ],
)

/** 변경 세트 헤더다. 현재 개정, 상태, 갱신 시각만 바꿀 수 있다. */
export const catalogChangeSets = pgTable(
  'catalog_change_sets',
  {
    id: uuid('id').primaryKey(),
    ...scopeColumns(),
    baseReleaseId: text('base_release_id')
      .notNull()
      .references(() => referenceReleases.id, { onDelete: 'restrict' }),
    basePublicReleaseId: text('base_public_release_id').references(() => referenceReleases.id, {
      onDelete: 'restrict',
    }),
    inheritedContractReleaseId: text('inherited_contract_release_id').references(
      () => referenceReleases.id,
      { onDelete: 'restrict' },
    ),
    contractPolicy: text('contract_policy'),
    currentRevisionId: uuid('current_revision_id'),
    status: text('status').notNull(),
    note: text('note'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('ux_catalog_change_sets_id_scope').on(table.id, table.scopeKey),
    index('ix_catalog_change_sets_scope_status').on(
      table.scopeKey,
      table.status,
      table.createdAt,
      table.id,
    ),
    scopeCheck('ck_catalog_change_sets_scope', table.scopeKey, table.organizationId),
    check(
      'ck_catalog_change_sets_status',
      sql`${table.status} in ('draft','in_review','approved','rejected','published')`,
    ),
    check(
      'ck_catalog_change_sets_contract',
      sql`(${table.scopeKey} = 'public' and ${table.contractPolicy} is null and ${table.basePublicReleaseId} is null and ${table.inheritedContractReleaseId} is null) or (${table.scopeKey} <> 'public' and ${table.contractPolicy} in ('contract_required','contract_then_public') and ${table.basePublicReleaseId} is not null)`,
    ),
    check(
      'ck_catalog_change_sets_note',
      sql`${table.note} is null or char_length(${table.note}) between 1 and 500`,
    ),
  ],
)

/** 변경 세트 개정이다. 저장한 변경, 검증, 영향은 바꾸지 않고, 달라지면 새 개정을 만든다. */
export const catalogChangeSetRevisions = pgTable(
  'catalog_change_set_revisions',
  {
    id: uuid('id').primaryKey(),
    changeSetId: uuid('change_set_id').notNull(),
    scopeKey: text('scope_key').notNull(),
    revisionNumber: integer('revision_number').notNull(),
    expectedParentId: uuid('expected_parent_id'),
    normalizedChanges: jsonb('normalized_changes').notNull(),
    candidateIds: uuid('candidate_ids')
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    contentHash: text('content_hash').notNull(),
    validation: jsonb('validation'),
    validationHash: text('validation_hash'),
    impactSummary: jsonb('impact_summary'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('ux_catalog_change_set_revisions_id_scope').on(table.id, table.scopeKey),
    uniqueIndex('ux_catalog_change_set_revisions_id_set').on(table.id, table.changeSetId),
    uniqueIndex('ux_catalog_change_set_revisions_number').on(
      table.changeSetId,
      table.revisionNumber,
    ),
    foreignKey({
      name: 'fk_catalog_change_set_revisions_set_scope',
      columns: [table.changeSetId, table.scopeKey],
      foreignColumns: [catalogChangeSets.id, catalogChangeSets.scopeKey],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_catalog_change_set_revisions_parent',
      columns: [table.expectedParentId, table.changeSetId],
      foreignColumns: [table.id, table.changeSetId],
    }).onDelete('restrict'),
    check('ck_catalog_change_set_revisions_number', sql`${table.revisionNumber} > 0`),
    check(
      'ck_catalog_change_set_revisions_parent',
      sql`(${table.revisionNumber} = 1) = (${table.expectedParentId} is null)`,
    ),
    check(
      'ck_catalog_change_set_revisions_hash',
      sql`${table.contentHash} ~ '^[a-f0-9]{64}$' and (${table.validationHash} is null or ${table.validationHash} ~ '^[a-f0-9]{64}$')`,
    ),
    check(
      'ck_catalog_change_set_revisions_validation',
      sql`(${table.validation} is null) = (${table.validationHash} is null) and (${table.validation} is null or jsonb_typeof(${table.validation}) = 'object')`,
    ),
    check(
      'ck_catalog_change_set_revisions_changes',
      sql`jsonb_typeof(${table.normalizedChanges}) = 'array' and jsonb_array_length(${table.normalizedChanges}) <= 1000`,
    ),
  ],
)

/** 승인이다. 승인한 개정과 내용·검증 해시를 기록하고, 저장한 뒤에는 바꾸지 않는다. */
export const catalogApprovals = pgTable(
  'catalog_approvals',
  {
    id: uuid('id').primaryKey(),
    changeSetRevisionId: uuid('change_set_revision_id').notNull(),
    scopeKey: text('scope_key').notNull(),
    approverId: uuid('approver_id').references(() => users.id, { onDelete: 'restrict' }),
    /** 시스템 정책의 승인이면 정책 이름이다(2D 단계 5). 사용자 승인이면 null이다. */
    approverSource: text('approver_source'),
    contentHash: text('content_hash').notNull(),
    validationHash: text('validation_hash').notNull(),
    acknowledgedWarnings: jsonb('acknowledged_warnings').notNull().default([]),
    comment: text('comment'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('ux_catalog_approvals_id_scope').on(table.id, table.scopeKey),
    uniqueIndex('ux_catalog_approvals_revision_hash').on(
      table.changeSetRevisionId,
      table.contentHash,
      table.validationHash,
    ),
    foreignKey({
      name: 'fk_catalog_approvals_revision_scope',
      columns: [table.changeSetRevisionId, table.scopeKey],
      foreignColumns: [catalogChangeSetRevisions.id, catalogChangeSetRevisions.scopeKey],
    }).onDelete('restrict'),
    check(
      'ck_catalog_approvals_hash',
      sql`${table.contentHash} ~ '^[a-f0-9]{64}$' and ${table.validationHash} ~ '^[a-f0-9]{64}$'`,
    ),
    check(
      'ck_catalog_approvals_approver',
      sql`(${table.approverId} is not null and ${table.approverSource} is null) or (${table.approverId} is null and ${table.approverSource} = 'auto_publish_policy')`,
    ),
    check(
      'ck_catalog_approvals_warnings',
      sql`jsonb_typeof(${table.acknowledgedWarnings}) = 'array'`,
    ),
    check(
      'ck_catalog_approvals_comment',
      sql`${table.comment} is null or char_length(${table.comment}) between 1 and 500`,
    ),
  ],
)

/** 변경 개정과 후보의 연결이다. 같은 범위의 후보만 연결한다. */
export const catalogChangeSetCandidates = pgTable(
  'catalog_change_set_candidates',
  {
    changeSetRevisionId: uuid('change_set_revision_id').notNull(),
    candidateId: uuid('candidate_id').notNull(),
    scopeKey: text('scope_key').notNull(),
  },
  (table) => [
    primaryKey({
      name: 'pk_catalog_change_set_candidates',
      columns: [table.changeSetRevisionId, table.candidateId],
    }),
    foreignKey({
      name: 'fk_catalog_change_set_candidates_revision',
      columns: [table.changeSetRevisionId, table.scopeKey],
      foreignColumns: [catalogChangeSetRevisions.id, catalogChangeSetRevisions.scopeKey],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_catalog_change_set_candidates_candidate',
      columns: [table.candidateId, table.scopeKey],
      foreignColumns: [stagedRecords.id, stagedRecords.scopeKey],
    }).onDelete('restrict'),
  ],
)

/** 항목 개정과 원문 근거의 연결이다. 조직 근거는 공개 개정에 연결할 수 없다. */
export const referenceRevisionEvidence = pgTable(
  'reference_revision_evidence',
  {
    revisionId: uuid('revision_id').notNull(),
    evidenceId: uuid('evidence_id')
      .notNull()
      .references(() => sourceEvidence.id, { onDelete: 'restrict' }),
    ...scopeColumns(),
  },
  (table) => [
    primaryKey({
      name: 'pk_reference_revision_evidence',
      columns: [table.revisionId, table.evidenceId],
    }),
    foreignKey({
      name: 'fk_reference_revision_evidence_revision',
      columns: [table.revisionId, table.scopeKey],
      foreignColumns: [referenceRevisions.id, referenceRevisions.scopeKey],
    }).onDelete('restrict'),
    index('ix_reference_revision_evidence_evidence').on(table.evidenceId),
    scopeCheck('ck_reference_revision_evidence_scope', table.scopeKey, table.organizationId),
  ],
)
