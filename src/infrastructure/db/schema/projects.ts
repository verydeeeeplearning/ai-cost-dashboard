import { sql } from 'drizzle-orm'
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { organizations, users } from './identity'
import { referenceReleases } from './reference'

/** 조직의 프로젝트다. 보관해도 참조와 기록은 남긴다. */
export const projects = pgTable(
  'projects',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    purpose: text('purpose').notNull().default(''),
    client: text('client').notNull().default(''),
    defaultCurrency: text('default_currency').notNull(),
    status: text('status').notNull().default('active'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    archivedBy: uuid('archived_by').references(() => users.id, { onDelete: 'restrict' }),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('ux_projects_org_id').on(table.organizationId, table.id),
    index('ix_projects_org_status').on(table.organizationId, table.status, table.updatedAt.desc()),
    check('ck_projects_name', sql`char_length(${table.name}) between 1 and 100`),
    check('ck_projects_purpose', sql`char_length(${table.purpose}) <= 500`),
    check('ck_projects_client', sql`char_length(${table.client}) <= 100`),
    check('ck_projects_currency', sql`${table.defaultCurrency} in ('USD', 'KRW')`),
    check('ck_projects_status', sql`${table.status} in ('active', 'archived')`),
    check(
      'ck_projects_archived',
      sql`(${table.status} = 'archived') = (${table.archivedBy} is not null and ${table.archivedAt} is not null)`,
    ),
  ],
)

/** 시나리오의 최신 개정 FK와 복제 원본 FK는 순환 참조이므로 0004 SQL에서 추가한다. */
export const scenarios = pgTable(
  'scenarios',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    projectId: uuid('project_id').notNull(),
    name: text('name').notNull(),
    status: text('status').notNull().default('active'),
    latestRevisionId: uuid('latest_revision_id'),
    latestRevisionNumber: integer('latest_revision_number').notNull().default(0),
    forkedFromRevisionId: uuid('forked_from_revision_id'),
    forkPurpose: text('fork_purpose'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    archivedBy: uuid('archived_by').references(() => users.id, { onDelete: 'restrict' }),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (table) => [
    foreignKey({
      name: 'fk_scenarios_org_project',
      columns: [table.organizationId, table.projectId],
      foreignColumns: [projects.organizationId, projects.id],
    }).onDelete('restrict'),
    uniqueIndex('ux_scenarios_org_id').on(table.organizationId, table.id),
    uniqueIndex('ux_scenarios_project_id').on(table.projectId, table.id),
    uniqueIndex('ux_scenarios_active_name')
      .on(table.projectId, table.name)
      .where(sql`${table.status} = 'active'`),
    check('ck_scenarios_name', sql`char_length(${table.name}) between 1 and 100`),
    check('ck_scenarios_status', sql`${table.status} in ('active', 'archived')`),
    check('ck_scenarios_latest_number', sql`${table.latestRevisionNumber} >= 0`),
    check(
      'ck_scenarios_latest_pair',
      sql`(${table.latestRevisionId} is null) = (${table.latestRevisionNumber} = 0)`,
    ),
    check(
      'ck_scenarios_fork_pair',
      sql`(${table.forkedFromRevisionId} is null) = (${table.forkPurpose} is null)`,
    ),
    check(
      'ck_scenarios_fork_purpose',
      sql`${table.forkPurpose} is null or ${table.forkPurpose} in ('copy', 'experiment', 'price_refresh')`,
    ),
    check(
      'ck_scenarios_archived',
      sql`(${table.status} = 'archived') = (${table.archivedBy} is not null and ${table.archivedAt} is not null)`,
    ),
  ],
)

/** 불변 개정본이다. 수정·삭제 거부와 부모 개정의 같은 시나리오 FK는 0004 SQL에 둔다. */
export const scenarioRevisions = pgTable(
  'scenario_revisions',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    scenarioId: uuid('scenario_id').notNull(),
    number: integer('number').notNull(),
    parentRevisionId: uuid('parent_revision_id'),
    input: jsonb('input').notNull(),
    inputSchemaVersion: integer('input_schema_version').notNull(),
    inputHash: text('input_hash').notNull(),
    inputSizeBytes: integer('input_size_bytes').notNull(),
    referenceReleaseId: text('reference_release_id')
      .notNull()
      .references(() => referenceReleases.id, { onDelete: 'restrict' }),
    note: text('note').notNull().default(''),
    assumptions: jsonb('assumptions').notNull(),
    source: text('source').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    requestId: text('request_id').notNull(),
  },
  (table) => [
    foreignKey({
      name: 'fk_revisions_org_scenario',
      columns: [table.organizationId, table.scenarioId],
      foreignColumns: [scenarios.organizationId, scenarios.id],
    }).onDelete('restrict'),
    uniqueIndex('ux_scenario_revisions_number').on(table.scenarioId, table.number),
    uniqueIndex('ux_scenario_revisions_org_id').on(table.organizationId, table.id),
    uniqueIndex('ux_scenario_revisions_scenario_id').on(table.scenarioId, table.id),
    index('ix_scenario_revisions_org_hash').on(table.organizationId, table.inputHash),
    index('ix_scenario_revisions_created_by').on(table.createdBy, table.createdAt),
    check('ck_revisions_number', sql`${table.number} >= 1`),
    check('ck_revisions_schema_version', sql`${table.inputSchemaVersion} >= 1`),
    check('ck_revisions_input_hash', sql`${table.inputHash} ~ '^[0-9a-f]{64}$'`),
    check('ck_revisions_input_size', sql`${table.inputSizeBytes} between 0 and 262144`),
    check('ck_revisions_note', sql`char_length(${table.note}) <= 500`),
    check(
      'ck_revisions_source',
      sql`${table.source} in ('editor','fork','import','share_link','public_link_copy','experiment')`,
    ),
  ],
)

/** 실패 실행은 같은 계산 키로 재시도할 수 있다. 상태 전이는 0004 SQL 트리거가 제한한다. */
export const calculationRuns = pgTable(
  'calculation_runs',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    revisionId: uuid('revision_id').notNull(),
    calculationKey: text('calculation_key'),
    calculationKind: text('calculation_kind').notNull().default('report'),
    status: text('status').notNull(),
    completeness: text('completeness'),
    manifest: jsonb('manifest').notNull(),
    engineVersion: text('engine_version').notNull(),
    engineArtifactHash: text('engine_artifact_hash').notNull(),
    catalogReleaseId: text('catalog_release_id')
      .notNull()
      .references(() => referenceReleases.id, { onDelete: 'restrict' }),
    inputHash: text('input_hash'),
    resultDocument: jsonb('result_document'),
    resultSchemaVersion: integer('result_schema_version'),
    resultHash: text('result_hash'),
    resultSummary: jsonb('result_summary'),
    comparisonBasis: jsonb('comparison_basis'),
    resultSizeBytes: integer('result_size_bytes'),
    failureCode: text('failure_code'),
    durationMs: integer('duration_ms').notNull(),
    requestedBy: uuid('requested_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    requestId: text('request_id').notNull(),
  },
  (table) => [
    foreignKey({
      name: 'fk_runs_org_revision',
      columns: [table.organizationId, table.revisionId],
      foreignColumns: [scenarioRevisions.organizationId, scenarioRevisions.id],
    }).onDelete('restrict'),
    uniqueIndex('ux_calculation_runs_org_id').on(table.organizationId, table.id),
    uniqueIndex('ux_calculation_runs_revision_id').on(table.revisionId, table.id),
    uniqueIndex('ux_calculation_runs_key')
      .on(table.revisionId, table.calculationKey)
      .where(sql`${table.status} <> 'failed'`),
    index('ix_calculation_runs_org_failed')
      .on(table.organizationId, table.createdAt.desc())
      .where(sql`${table.status} = 'failed'`),
    check(
      'ck_runs_calculation_key',
      sql`${table.calculationKey} is null or ${table.calculationKey} ~ '^run-[0-9a-f]{16}$'`,
    ),
    check('ck_runs_kind', sql`${table.calculationKind} = 'report'`),
    check('ck_runs_status', sql`${table.status} in ('queued', 'running', 'completed', 'failed')`),
    check(
      'ck_runs_completeness',
      sql`${table.completeness} is null or ${table.completeness} in ('complete', 'incomplete')`,
    ),
    check(
      'ck_runs_input_hash',
      sql`${table.inputHash} is null or ${table.inputHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'ck_runs_result_hash',
      sql`${table.resultHash} is null or ${table.resultHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check('ck_runs_duration', sql`${table.durationMs} >= 0`),
    check(
      'ck_runs_result_size',
      sql`${table.resultSizeBytes} is null or ${table.resultSizeBytes} >= 0`,
    ),
    check(
      'ck_runs_completed',
      sql`${table.status} <> 'completed' or (${table.completeness} is not null and ${table.resultDocument} is not null and ${table.resultHash} is not null and ${table.resultSummary} is not null and ${table.comparisonBasis} is not null and ${table.failureCode} is null)`,
    ),
    check(
      'ck_runs_failed',
      sql`${table.status} <> 'failed' or (${table.failureCode} is not null and ${table.resultDocument} is null and ${table.completeness} is null)`,
    ),
    check(
      'ck_runs_input_required',
      sql`${table.status} = 'failed' or (${table.calculationKey} is not null and ${table.inputHash} is not null)`,
    ),
  ],
)
