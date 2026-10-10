import { tcaLegacyProjectionRows } from './tca-legacy-plan-projections'
import { sql } from 'drizzle-orm'
import {
  check,
  foreignKey,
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
import { businessServiceRevisions } from './enterprise-context'
import { projects } from './projects'
import { projectWorkloads } from './enterprise-workloads'
import { referenceRevisions } from './publication'
import { enterpriseResourceAllocationRevisions } from './enterprise-investments'

const revisionColumns = () => ({
  id: uuid('id').primaryKey(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'restrict' }),
  dataMode: text('data_mode').notNull(),
  entityId: uuid('entity_id').notNull(),
  revisionNo: integer('revision_no').notNull(),
  parentRevisionId: uuid('parent_revision_id'),
  schemaVersion: integer('schema_version').notNull(),
  payloadHash: text('payload_hash').notNull(),
  payload: jsonb('payload').notNull(),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id, { onDelete: 'restrict' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
})

/** head·동일 entity 부모 참조·추가 전용 trigger는 대응 migration에서 관리한다. */
export const tcaLedgers = pgTable(
  'tca_ledgers',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    dataMode: text('data_mode').notNull(),
    currentRevisionId: uuid('current_revision_id'),
    generation: integer('generation').notNull().default(0),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex('ux_tca_ledger_scope').on(t.organizationId, t.dataMode, t.id),
    check('ck_tca_ledger_mode', sql`${t.dataMode} in ('demo','customer')`),
    check(
      'ck_tca_ledger_head',
      sql`${t.generation}>=0 and (${t.generation}=0)=(${t.currentRevisionId} is null) and ${t.createdAt}<=${t.updatedAt}`,
    ),
  ],
)

export const tcaBoundaryRevisions = pgTable(
  'tca_boundary_revisions',
  {
    ...revisionColumns(),
    targetType: text('target_type').notNull(),
    projectId: uuid('project_id'),
    serviceId: uuid('service_id'),
    serviceRevisionId: uuid('service_revision_id'),
    periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
    periodEnd: timestamp('period_end', { withTimezone: true }).notNull(),
    timeZone: text('time_zone').notNull(),
    reportingCurrency: text('reporting_currency').notNull(),
    recognitionBasis: text('recognition_basis').notNull(),
    taxPolicy: text('tax_policy').notNull(),
    fxPolicyRevisionId: uuid('fx_policy_revision_id'),
    allocationPolicyRevisionId: uuid('allocation_policy_revision_id'),
  },
  (t) => [
    uniqueIndex('ux_tca_boundary_scope').on(t.organizationId, t.dataMode, t.id),
    uniqueIndex('ux_tca_boundary_parent').on(t.organizationId, t.dataMode, t.entityId, t.id),
    uniqueIndex('ux_tca_boundary_number').on(
      t.organizationId,
      t.dataMode,
      t.entityId,
      t.revisionNo,
    ),
    uniqueIndex('ux_tca_boundary_project').on(t.organizationId, t.dataMode, t.id, t.projectId),
    foreignKey({
      name: 'fk_tca_boundary_project',
      columns: [t.organizationId, t.projectId],
      foreignColumns: [projects.organizationId, projects.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_tca_boundary_service',
      columns: [t.organizationId, t.serviceId, t.dataMode, t.serviceRevisionId],
      foreignColumns: [
        businessServiceRevisions.organizationId,
        businessServiceRevisions.serviceId,
        businessServiceRevisions.dataMode,
        businessServiceRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_tca_boundary_fx',
      columns: [t.fxPolicyRevisionId],
      foreignColumns: [referenceRevisions.id],
    }).onDelete('restrict'),
    check(
      'ck_tca_boundary_target',
      sql`(${t.targetType}='service' and ${t.serviceId} is not null and ${t.serviceRevisionId} is not null and ${t.projectId} is null) or (${t.targetType}='project' and ${t.projectId} is not null and ${t.serviceId} is null and ${t.serviceRevisionId} is null)`,
    ),
    check(
      'ck_tca_boundary_version',
      sql`${t.schemaVersion}=1 and ${t.revisionNo}>=1 and (${t.revisionNo}=1)=(${t.parentRevisionId} is null) and ${t.id}<>${t.entityId}`,
    ),
    check('ck_tca_boundary_mode', sql`${t.dataMode} in ('demo','customer')`),
    check(
      'ck_tca_boundary_hash',
      sql`${t.payloadHash} ~ '^[a-f0-9]{64}$' and jsonb_typeof(${t.payload})='object'`,
    ),
    check(
      'ck_tca_boundary_period',
      sql`${t.periodStart}<${t.periodEnd} and ${t.reportingCurrency} ~ '^[A-Z]{3}$'`,
    ),
    check(
      'ck_tca_boundary_policy',
      sql`${t.recognitionBasis} in ('nominal_cash','period_cost') and ${t.taxPolicy} in ('exclude','include_nonrecoverable','reported')`,
    ),
    foreignKey({
      name: 'fk_tca_boundary_allocation',
      columns: [t.organizationId, t.dataMode, t.allocationPolicyRevisionId],
      foreignColumns: [
        enterpriseResourceAllocationRevisions.organizationId,
        enterpriseResourceAllocationRevisions.dataMode,
        enterpriseResourceAllocationRevisions.id,
      ],
    }).onDelete('restrict'),
  ],
)

export const tcaBoundaryWorkloads = pgTable(
  'tca_boundary_workloads',
  {
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    boundaryRevisionId: uuid('boundary_revision_id').notNull(),
    projectId: uuid('project_id').notNull(),
    projectWorkloadId: uuid('project_workload_id').notNull(),
    position: integer('position').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.boundaryRevisionId, t.projectWorkloadId] }),
    uniqueIndex('ux_tca_boundary_workload_position').on(t.boundaryRevisionId, t.position),
    foreignKey({
      name: 'fk_tca_boundary_workload_owner',
      columns: [t.organizationId, t.dataMode, t.boundaryRevisionId, t.projectId],
      foreignColumns: [
        tcaBoundaryRevisions.organizationId,
        tcaBoundaryRevisions.dataMode,
        tcaBoundaryRevisions.id,
        tcaBoundaryRevisions.projectId,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_tca_boundary_workload_source',
      columns: [t.organizationId, t.projectId, t.dataMode, t.projectWorkloadId],
      foreignColumns: [
        projectWorkloads.organizationId,
        projectWorkloads.projectId,
        projectWorkloads.dataMode,
        projectWorkloads.id,
      ],
    }).onDelete('restrict'),
    check('ck_tca_boundary_workload_position', sql`${t.position}>=0`),
  ],
)

export const tcaCostLineRevisions = pgTable(
  'tca_cost_line_revisions',
  {
    ...revisionColumns(),
    boundaryRevisionId: uuid('boundary_revision_id').notNull(),
    economicEventId: uuid('economic_event_id').notNull(),
    sourceLineKey: text('source_line_key').notNull(),
    categoryId: text('category_id').notNull(),
    inclusion: text('inclusion').notNull(),
    includedInLineId: uuid('included_in_line_id'),
    amountState: text('amount_state').notNull(),
    originalAmount: text('original_amount'),
    originalCurrency: text('original_currency'),
    projectionId: uuid('projection_id'),
    projectionRowKey: text('projection_row_key'),
  },
  (t) => [
    uniqueIndex('ux_tca_line_scope').on(t.organizationId, t.dataMode, t.boundaryRevisionId, t.id),
    uniqueIndex('ux_tca_line_entity_scope').on(
      t.organizationId,
      t.dataMode,
      t.boundaryRevisionId,
      t.entityId,
      t.id,
    ),
    uniqueIndex('ux_tca_line_parent').on(t.organizationId, t.dataMode, t.entityId, t.id),
    uniqueIndex('ux_tca_line_number').on(t.organizationId, t.dataMode, t.entityId, t.revisionNo),
    foreignKey({
      name: 'fk_tca_line_boundary',
      columns: [t.organizationId, t.dataMode, t.boundaryRevisionId],
      foreignColumns: [
        tcaBoundaryRevisions.organizationId,
        tcaBoundaryRevisions.dataMode,
        tcaBoundaryRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_tca_line_projection',
      columns: [t.organizationId, t.dataMode, t.projectionId, t.projectionRowKey],
      foreignColumns: [
        tcaLegacyProjectionRows.organizationId,
        tcaLegacyProjectionRows.dataMode,
        tcaLegacyProjectionRows.projectionId,
        tcaLegacyProjectionRows.rowKey,
      ],
    }).onDelete('restrict'),
    check(
      'ck_tca_line_projection',
      sql`(${t.projectionId} is null)=(${t.projectionRowKey} is null)`,
    ),
    check(
      'ck_tca_line_version',
      sql`${t.schemaVersion} in (1,2,3,4) and ${t.revisionNo}>=1 and (${t.revisionNo}=1)=(${t.parentRevisionId} is null) and ${t.id}<>${t.entityId}`,
    ),
    check(
      'ck_tca_line_hash',
      sql`${t.payloadHash} ~ '^[a-f0-9]{64}$' and jsonb_typeof(${t.payload})='object'`,
    ),
    check(
      'ck_tca_line_inclusion',
      sql`${t.inclusion} in ('separate','included_in_other','allocation_decomposition','excluded','unresolved') and (${t.inclusion} in ('included_in_other','allocation_decomposition'))=(${t.includedInLineId} is not null)`,
    ),
    check(
      'ck_tca_line_amount',
      sql`${t.amountState} in ('calculated','unknown','not_applicable') and (${t.originalAmount} is null)=(${t.originalCurrency} is null) and (${t.amountState}<>'calculated' or ${t.originalAmount} is not null) and (${t.amountState}<>'not_applicable' or ${t.originalAmount} is null) and (${t.originalAmount} is null or (${t.originalAmount} ~ '^-?[0-9]+([.][0-9]{1,12})?$' and ${t.originalCurrency} ~ '^[A-Z]{3}$'))`,
    ),
  ],
)

export const tcaCostLineWorkloads = pgTable(
  'tca_cost_line_workloads',
  {
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    boundaryRevisionId: uuid('boundary_revision_id').notNull(),
    lineRevisionId: uuid('line_revision_id').primaryKey(),
    projectId: uuid('project_id').notNull(),
    projectWorkloadId: uuid('project_workload_id').notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_tca_line_workload_owner',
      columns: [t.organizationId, t.dataMode, t.boundaryRevisionId, t.lineRevisionId],
      foreignColumns: [
        tcaCostLineRevisions.organizationId,
        tcaCostLineRevisions.dataMode,
        tcaCostLineRevisions.boundaryRevisionId,
        tcaCostLineRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_tca_line_workload_source',
      columns: [t.organizationId, t.projectId, t.dataMode, t.projectWorkloadId],
      foreignColumns: [
        projectWorkloads.organizationId,
        projectWorkloads.projectId,
        projectWorkloads.dataMode,
        projectWorkloads.id,
      ],
    }).onDelete('restrict'),
  ],
)

export const tcaLedgerRevisions = pgTable(
  'tca_ledger_revisions',
  {
    ...revisionColumns(),
    boundaryRevisionId: uuid('boundary_revision_id').notNull(),
  },
  (t) => [
    uniqueIndex('ux_tca_revision_parent').on(t.organizationId, t.dataMode, t.entityId, t.id),
    uniqueIndex('ux_tca_revision_scope').on(
      t.organizationId,
      t.dataMode,
      t.id,
      t.boundaryRevisionId,
    ),
    uniqueIndex('ux_tca_revision_number').on(
      t.organizationId,
      t.dataMode,
      t.entityId,
      t.revisionNo,
    ),
    foreignKey({
      name: 'fk_tca_revision_ledger',
      columns: [t.organizationId, t.dataMode, t.entityId],
      foreignColumns: [tcaLedgers.organizationId, tcaLedgers.dataMode, tcaLedgers.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_tca_revision_boundary',
      columns: [t.organizationId, t.dataMode, t.boundaryRevisionId],
      foreignColumns: [
        tcaBoundaryRevisions.organizationId,
        tcaBoundaryRevisions.dataMode,
        tcaBoundaryRevisions.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_tca_revision_version',
      sql`${t.schemaVersion}=1 and ${t.revisionNo}>=1 and (${t.revisionNo}=1)=(${t.parentRevisionId} is null) and ${t.id}<>${t.entityId}`,
    ),
    check(
      'ck_tca_revision_hash',
      sql`${t.payloadHash} ~ '^[a-f0-9]{64}$' and jsonb_typeof(${t.payload})='object'`,
    ),
  ],
)

/** 포함 부모는 같은 고정 원장의 membership FK로 검사한다. JSON의 UUID만으로 부모를 인정하지 않는다. */
export const tcaLedgerLines = pgTable(
  'tca_ledger_lines',
  {
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    ledgerRevisionId: uuid('ledger_revision_id').notNull(),
    boundaryRevisionId: uuid('boundary_revision_id').notNull(),
    lineRevisionId: uuid('line_revision_id').notNull(),
    lineEntityId: uuid('line_entity_id').notNull(),
    parentLineEntityId: uuid('parent_line_entity_id'),
    sourceLineKey: text('source_line_key').notNull(),
    economicEventId: uuid('economic_event_id').notNull(),
    inclusion: text('inclusion').notNull(),
    position: integer('position').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.ledgerRevisionId, t.lineRevisionId] }),
    uniqueIndex('ux_tca_member_entity').on(
      t.organizationId,
      t.dataMode,
      t.ledgerRevisionId,
      t.boundaryRevisionId,
      t.lineEntityId,
    ),
    uniqueIndex('ux_tca_member_source').on(t.ledgerRevisionId, t.sourceLineKey),
    uniqueIndex('ux_tca_member_position').on(t.ledgerRevisionId, t.position),
    uniqueIndex('ux_tca_member_event')
      .on(t.ledgerRevisionId, t.economicEventId)
      .where(sql`${t.inclusion} in ('separate','unresolved')`),
    foreignKey({
      name: 'fk_tca_member_ledger',
      columns: [t.organizationId, t.dataMode, t.ledgerRevisionId, t.boundaryRevisionId],
      foreignColumns: [
        tcaLedgerRevisions.organizationId,
        tcaLedgerRevisions.dataMode,
        tcaLedgerRevisions.id,
        tcaLedgerRevisions.boundaryRevisionId,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_tca_member_line',
      columns: [
        t.organizationId,
        t.dataMode,
        t.boundaryRevisionId,
        t.lineEntityId,
        t.lineRevisionId,
      ],
      foreignColumns: [
        tcaCostLineRevisions.organizationId,
        tcaCostLineRevisions.dataMode,
        tcaCostLineRevisions.boundaryRevisionId,
        tcaCostLineRevisions.entityId,
        tcaCostLineRevisions.id,
      ],
    }).onDelete('restrict'),
    check('ck_tca_member_position', sql`${t.position}>=0`),
  ],
)
