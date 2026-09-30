import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { budgetBaselines } from './budgets'
import { organizations, users } from './identity'
import { ingestionRuns, sourceEvidence } from './ingestion'
import { projects } from './projects'
import { catalogSources } from './publication'

const orgScopeCheck = (name: string, scopeKey: unknown, organizationId: unknown) =>
  check(name, sql`${scopeKey} = 'org:' || ${organizationId}::text`)

/**
 * 공급업체 비용 API 연결이다(2C 7-5, D7). 서버 등록부의 alias만 저장하고, 키 원문과 환경 변수 이름은 저장하지 않는다.
 * 연결을 끄면 수집에서 제외할 뿐, 확정한 실적은 삭제하지 않는다.
 */
export const billingConnections = pgTable(
  'billing_connections',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    scopeKey: text('scope_key').notNull(),
    sourceId: uuid('source_id').notNull(),
    provider: text('provider').notNull(),
    alias: text('alias').notNull(),
    externalAccountId: text('external_account_id').notNull(),
    allowedDimensions: jsonb('allowed_dimensions').$type<string[]>().notNull().default([]),
    enabled: boolean('enabled').notNull().default(true),
    version: integer('version').notNull().default(1),
    lastCheckedAt: timestamp('last_checked_at', { withTimezone: true }),
    lastSuccessAt: timestamp('last_success_at', { withTimezone: true }),
    lastErrorCode: text('last_error_code'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('ux_billing_connections_org_id').on(table.organizationId, table.id),
    uniqueIndex('ux_billing_connections_alias').on(table.alias),
    uniqueIndex('ux_billing_connections_account').on(
      table.organizationId,
      table.provider,
      table.externalAccountId,
    ),
    foreignKey({
      name: 'fk_billing_connections_source_scope',
      columns: [table.sourceId, table.scopeKey],
      foreignColumns: [catalogSources.id, catalogSources.scopeKey],
    }).onDelete('restrict'),
    orgScopeCheck('ck_billing_connections_scope', table.scopeKey, table.organizationId),
    check('ck_billing_connections_provider', sql`${table.provider} in ('openai','anthropic')`),
    check('ck_billing_connections_alias', sql`${table.alias} ~ '^[a-z0-9][a-z0-9-]{0,62}$'`),
    check(
      'ck_billing_connections_account',
      sql`char_length(${table.externalAccountId}) between 1 and 200`,
    ),
    check(
      'ck_billing_connections_dimensions',
      sql`jsonb_typeof(${table.allowedDimensions}) = 'array'`,
    ),
    check('ck_billing_connections_version', sql`${table.version} >= 1`),
  ],
)

/**
 * 실적 배치다(2C 7-2). CSV 1개 또는 API 동기화 1회가 배치 1개다. 원문·검증·범위는 만든 뒤 바꾸지 않고, 상태는
 * previewed에서 confirmed 또는 rejected로 한 번만 바뀐다(0016 트리거).
 */
export const billingImports = pgTable(
  'billing_imports',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    scopeKey: text('scope_key').notNull(),
    sourceId: uuid('source_id').notNull(),
    runId: uuid('run_id').notNull(),
    evidenceId: uuid('evidence_id'),
    connectionId: uuid('connection_id'),
    provider: text('provider').notNull(),
    externalAccountId: text('external_account_id').notNull(),
    sourceKind: text('source_kind').notNull(),
    recordKind: text('record_kind').notNull(),
    costKind: text('cost_kind'),
    grain: text('grain').notNull(),
    periodStart: date('period_start', { mode: 'string' }).notNull(),
    periodEnd: date('period_end', { mode: 'string' }).notNull(),
    timezone: text('timezone').notNull().default('UTC'),
    fileHash: text('file_hash').notNull(),
    fileName: text('file_name'),
    status: text('status').notNull().default('previewed'),
    completeness: text('completeness').notNull(),
    rowCount: integer('row_count').notNull(),
    errorCount: integer('error_count').notNull(),
    validation: jsonb('validation').notNull(),
    confirmedBy: uuid('confirmed_by').references(() => users.id, { onDelete: 'restrict' }),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    rejectedBy: uuid('rejected_by').references(() => users.id, { onDelete: 'restrict' }),
    rejectedAt: timestamp('rejected_at', { withTimezone: true }),
    rejectReason: text('reject_reason'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    requestId: text('request_id').notNull(),
  },
  (table) => [
    uniqueIndex('ux_billing_imports_org_id').on(table.organizationId, table.id),
    uniqueIndex('ux_billing_imports_run').on(table.runId),
    index('ix_billing_imports_org_created').on(
      table.organizationId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    foreignKey({
      name: 'fk_billing_imports_source_scope',
      columns: [table.sourceId, table.scopeKey],
      foreignColumns: [catalogSources.id, catalogSources.scopeKey],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_billing_imports_run_scope',
      columns: [table.runId, table.scopeKey],
      foreignColumns: [ingestionRuns.id, ingestionRuns.scopeKey],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_billing_imports_evidence_scope',
      columns: [table.evidenceId, table.scopeKey],
      foreignColumns: [sourceEvidence.id, sourceEvidence.scopeKey],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_billing_imports_connection',
      columns: [table.organizationId, table.connectionId],
      foreignColumns: [billingConnections.organizationId, billingConnections.id],
    }).onDelete('restrict'),
    orgScopeCheck('ck_billing_imports_scope', table.scopeKey, table.organizationId),
    check('ck_billing_imports_source_kind', sql`${table.sourceKind} in ('csv','api')`),
    check(
      'ck_billing_imports_kind',
      sql`(${table.recordKind} = 'cost' and ${table.costKind} in ('reported_cost','invoiced_cost','usage_estimate')) or (${table.recordKind} = 'usage' and ${table.costKind} is null)`,
    ),
    check('ck_billing_imports_grain', sql`${table.grain} in ('day','month')`),
    check('ck_billing_imports_period', sql`${table.periodStart} < ${table.periodEnd}`),
    check('ck_billing_imports_hash', sql`${table.fileHash} ~ '^[a-f0-9]{64}$'`),
    check(
      'ck_billing_imports_status',
      sql`${table.status} in ('previewed','confirmed','rejected')`,
    ),
    check('ck_billing_imports_completeness', sql`${table.completeness} in ('complete','partial')`),
    check(
      'ck_billing_imports_counts',
      sql`${table.rowCount} >= 0 and ${table.errorCount} between 0 and ${table.rowCount}`,
    ),
    check(
      'ck_billing_imports_confirmed',
      sql`(${table.status} = 'confirmed') = (${table.confirmedAt} is not null and ${table.confirmedBy} is not null)`,
    ),
    check(
      'ck_billing_imports_rejected',
      sql`(${table.status} = 'rejected') = (${table.rejectedAt} is not null and ${table.rejectedBy} is not null and char_length(${table.rejectReason}) between 1 and 500)`,
    ),
    check(
      'ck_billing_imports_provider',
      sql`${table.provider} ~ '^[a-z0-9][a-z0-9-]{0,39}$' and char_length(${table.externalAccountId}) between 1 and 200`,
    ),
  ],
)

/**
 * 실적 레코드다(2C 7-2). 파일의 모든 행을 행 번호·문제와 함께 저장하고, 집계는 문제가 없고 포함한 행만 읽는다. 포함
 * 여부(included)는 배치가 previewed일 때만 바꿀 수 있고, 다른 열과 확정한 배치의 행은 바꾸거나 삭제할 수 없다.
 */
export const billingRecords = pgTable(
  'billing_records',
  {
    id: uuid('id').primaryKey(),
    importId: uuid('import_id').notNull(),
    organizationId: uuid('organization_id').notNull(),
    rowNumber: integer('row_number').notNull(),
    recordKey: text('record_key').notNull(),
    recordKind: text('record_kind'),
    costKind: text('cost_kind'),
    component: text('component'),
    sourceRecordId: text('source_record_id').notNull(),
    periodStart: text('period_start').notNull(),
    periodEnd: text('period_end').notNull(),
    externalProjectId: text('external_project_id'),
    workspaceId: text('workspace_id'),
    modelId: text('model_id'),
    dimension: text('dimension'),
    amount: numeric('amount'),
    currency: text('currency'),
    quantity: numeric('quantity'),
    unit: text('unit'),
    taxIncluded: boolean('tax_included'),
    creditsIncluded: boolean('credits_included'),
    finalized: boolean('finalized'),
    note: text('note'),
    issues: jsonb('issues').$type<{ field: string; code: string }[]>().notNull(),
    valid: boolean('valid').notNull(),
    included: boolean('included').notNull(),
  },
  (table) => [
    uniqueIndex('ux_billing_records_row').on(table.importId, table.rowNumber),
    index('ix_billing_records_import_key').on(table.importId, table.recordKey),
    index('ix_billing_records_aggregate').on(
      table.organizationId,
      table.importId,
      table.periodStart,
      table.component,
      table.currency,
    ),
    foreignKey({
      name: 'fk_billing_records_import',
      columns: [table.organizationId, table.importId],
      foreignColumns: [billingImports.organizationId, billingImports.id],
    }).onDelete('restrict'),
    check('ck_billing_records_included', sql`not ${table.included} or ${table.valid}`),
    check(
      'ck_billing_records_valid',
      sql`not ${table.valid} or ((${table.recordKind} = 'cost' and ${table.amount} is not null and ${table.currency} ~ '^[A-Z]{3}$') or (${table.recordKind} = 'usage' and ${table.quantity} >= 0 and ${table.unit} is not null))`,
    ),
    check('ck_billing_records_issues', sql`jsonb_typeof(${table.issues}) = 'array'`),
  ],
)

/**
 * 실적의 현재 배치 포인터다(2C 7-4). 계정·레코드 종류·비용 종류·기간(일별은 UTC 날짜, 월별은 달)마다 현재 배치 1개를
 * 가리킨다. 정정은 새 배치를 확정해 포인터를 바꾸며, 이전 배치는 보존한다.
 */
export const billingDatasetHeads = pgTable(
  'billing_dataset_heads',
  {
    organizationId: uuid('organization_id').notNull(),
    provider: text('provider').notNull(),
    externalAccountId: text('external_account_id').notNull(),
    recordKind: text('record_kind').notNull(),
    costKind: text('cost_kind').notNull(),
    rangeStart: date('range_start', { mode: 'string' }).notNull(),
    rangeEnd: date('range_end', { mode: 'string' }).notNull(),
    grain: text('grain').notNull(),
    currentImportId: uuid('current_import_id').notNull(),
    completeness: text('completeness').notNull(),
    generation: integer('generation').notNull().default(1),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({
      name: 'pk_billing_dataset_heads',
      columns: [
        table.organizationId,
        table.provider,
        table.externalAccountId,
        table.recordKind,
        table.costKind,
        table.rangeStart,
      ],
    }),
    index('ix_billing_dataset_heads_import').on(table.currentImportId),
    foreignKey({
      name: 'fk_billing_dataset_heads_import',
      columns: [table.organizationId, table.currentImportId],
      foreignColumns: [billingImports.organizationId, billingImports.id],
    }).onDelete('restrict'),
    check('ck_billing_dataset_heads_range', sql`${table.rangeStart} < ${table.rangeEnd}`),
    check('ck_billing_dataset_heads_grain', sql`${table.grain} in ('day','month')`),
    check(
      'ck_billing_dataset_heads_completeness',
      sql`${table.completeness} in ('complete','partial')`,
    ),
  ],
)

/**
 * 외부 차원과 프로젝트의 매핑이다(2C 7-8). 같은 외부 차원의 적용 기간은 겹칠 수 없고(0016 트리거), 행은 바꾸지 않는다.
 * 매핑을 끝낼 때만 비어 있는 종료일을 한 번 채울 수 있다.
 */
export const billingProjectMappings = pgTable(
  'billing_project_mappings',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    provider: text('provider').notNull(),
    externalAccountId: text('external_account_id').notNull(),
    dimensionType: text('dimension_type').notNull(),
    dimensionId: text('dimension_id').notNull(),
    projectId: uuid('project_id').notNull(),
    validFrom: date('valid_from', { mode: 'string' }).notNull(),
    validUntil: date('valid_until', { mode: 'string' }),
    mappingVersion: integer('mapping_version').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('ux_billing_project_mappings_version').on(
      table.organizationId,
      table.mappingVersion,
    ),
    index('ix_billing_project_mappings_dimension').on(
      table.organizationId,
      table.provider,
      table.externalAccountId,
      table.dimensionType,
      table.dimensionId,
    ),
    foreignKey({
      name: 'fk_billing_project_mappings_project',
      columns: [table.organizationId, table.projectId],
      foreignColumns: [projects.organizationId, projects.id],
    }).onDelete('restrict'),
    check(
      'ck_billing_project_mappings_type',
      sql`${table.dimensionType} in ('project','workspace')`,
    ),
    check(
      'ck_billing_project_mappings_period',
      sql`${table.validUntil} is null or ${table.validFrom} < ${table.validUntil}`,
    ),
    check(
      'ck_billing_project_mappings_ids',
      sql`char_length(${table.dimensionId}) between 1 and 200 and ${table.mappingVersion} >= 1`,
    ),
  ],
)

/**
 * 승인 예산의 기간과 달력 날짜의 대응이다(2C 7-8). Y1·Y2·Y3는 예측 기간이므로, 승인자가 기간마다 실제 [시작, 종료)
 * 날짜를 지정한다. 행은 바꾸거나 삭제하지 않고, 새 대응은 새 행이다.
 */
export const actualPeriodMappings = pgTable(
  'actual_period_mappings',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    projectId: uuid('project_id').notNull(),
    baselineId: uuid('baseline_id').notNull(),
    periods: jsonb('periods').$type<{ periodId: string; start: string; end: string }[]>().notNull(),
    costScope: jsonb('cost_scope').$type<Record<string, unknown>>().notNull(),
    conversionPolicy: jsonb('conversion_policy').$type<Record<string, unknown>>().notNull(),
    contentHash: text('content_hash').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    requestId: text('request_id').notNull(),
  },
  (table) => [
    index('ix_actual_period_mappings_project').on(
      table.projectId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    foreignKey({
      name: 'fk_actual_period_mappings_project',
      columns: [table.organizationId, table.projectId],
      foreignColumns: [projects.organizationId, projects.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_actual_period_mappings_baseline',
      columns: [table.projectId, table.baselineId],
      foreignColumns: [budgetBaselines.projectId, budgetBaselines.id],
    }).onDelete('restrict'),
    check(
      'ck_actual_period_mappings_json',
      sql`jsonb_typeof(${table.periods}) = 'array' and jsonb_typeof(${table.costScope}) = 'object' and jsonb_typeof(${table.conversionPolicy}) = 'object'`,
    ),
    check('ck_actual_period_mappings_hash', sql`${table.contentHash} ~ '^[a-f0-9]{64}$'`),
  ],
)
