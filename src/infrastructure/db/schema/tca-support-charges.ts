import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  integer,
  timestamp,
  jsonb,
  uniqueIndex,
  foreignKey,
  check,
  primaryKey,
} from 'drizzle-orm/pg-core'
import { organizations, users } from './identity'
import { tcaBoundaryRevisions, tcaLedgerRevisions, tcaCostLineRevisions } from './tca-ledger'
const scope = () => ({
  organizationId: uuid('organization_id').notNull(),
  dataMode: text('data_mode').notNull(),
})
const revision = () => ({
  id: uuid('id').primaryKey(),
  ...scope(),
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
export const tcaSupportChargePolicies = pgTable(
  'tca_support_charge_policies',
  {
    id: uuid('id').primaryKey(),
    ...scope(),
    currentRevisionId: uuid('current_revision_id'),
    generation: integer('generation').notNull().default(0),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex('ux_support_policy_scope').on(t.organizationId, t.dataMode, t.id),
    foreignKey({
      name: 'fk_support_policy_org',
      columns: [t.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete('restrict'),
    check(
      'ck_support_policy_head',
      sql`${t.generation}>=0 and (${t.generation}=0)=(${t.currentRevisionId} is null) and ${t.createdAt}<=${t.updatedAt}`,
    ),
    check('ck_support_policy_mode', sql`${t.dataMode} in ('demo','customer')`),
  ],
)
export const tcaSupportChargePolicyRevisions = pgTable(
  'tca_support_charge_policy_revisions',
  { ...revision(), boundaryRevisionId: uuid('boundary_revision_id').notNull() },
  (t) => [
    uniqueIndex('ux_support_policy_revision_scope').on(t.organizationId, t.dataMode, t.id),
    uniqueIndex('ux_support_policy_revision_parent').on(
      t.organizationId,
      t.dataMode,
      t.entityId,
      t.id,
    ),
    uniqueIndex('ux_support_policy_revision_number').on(
      t.organizationId,
      t.dataMode,
      t.entityId,
      t.revisionNo,
    ),
    foreignKey({
      name: 'fk_support_policy_revision_owner',
      columns: [t.organizationId, t.dataMode, t.entityId],
      foreignColumns: [
        tcaSupportChargePolicies.organizationId,
        tcaSupportChargePolicies.dataMode,
        tcaSupportChargePolicies.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_support_policy_revision_boundary',
      columns: [t.organizationId, t.dataMode, t.boundaryRevisionId],
      foreignColumns: [
        tcaBoundaryRevisions.organizationId,
        tcaBoundaryRevisions.dataMode,
        tcaBoundaryRevisions.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_support_policy_revision',
      sql`${t.schemaVersion}=1 and ${t.revisionNo}>=1 and (${t.revisionNo}=1)=(${t.parentRevisionId} is null) and ${t.id}<>${t.entityId}`,
    ),
    check('ck_support_policy_revision_mode', sql`${t.dataMode} in ('demo','customer')`),
    check(
      'ck_support_policy_revision_hash',
      sql`${t.payloadHash} ~ '^[a-f0-9]{64}$' and jsonb_typeof(${t.payload})='object'`,
    ),
  ],
)
export const tcaSupportChargeCalculations = pgTable(
  'tca_support_charge_calculations',
  {
    ...revision(),
    boundaryRevisionId: uuid('boundary_revision_id').notNull(),
    sourceLedgerRevisionId: uuid('source_ledger_revision_id').notNull(),
    policyRevisionId: uuid('policy_revision_id').notNull(),
    outputLineRevisionId: uuid('output_line_revision_id').notNull(),
  },
  (t) => [
    uniqueIndex('ux_support_calculation_scope').on(t.organizationId, t.dataMode, t.id),
    uniqueIndex('ux_support_calculation_boundary').on(
      t.organizationId,
      t.dataMode,
      t.boundaryRevisionId,
      t.id,
    ),
    uniqueIndex('ux_support_calculation_output').on(
      t.organizationId,
      t.dataMode,
      t.outputLineRevisionId,
    ),
    foreignKey({
      name: 'fk_support_calculation_boundary',
      columns: [t.organizationId, t.dataMode, t.boundaryRevisionId],
      foreignColumns: [
        tcaBoundaryRevisions.organizationId,
        tcaBoundaryRevisions.dataMode,
        tcaBoundaryRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_support_calculation_ledger',
      columns: [t.organizationId, t.dataMode, t.sourceLedgerRevisionId, t.boundaryRevisionId],
      foreignColumns: [
        tcaLedgerRevisions.organizationId,
        tcaLedgerRevisions.dataMode,
        tcaLedgerRevisions.id,
        tcaLedgerRevisions.boundaryRevisionId,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_support_calculation_policy',
      columns: [t.organizationId, t.dataMode, t.policyRevisionId],
      foreignColumns: [
        tcaSupportChargePolicyRevisions.organizationId,
        tcaSupportChargePolicyRevisions.dataMode,
        tcaSupportChargePolicyRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_support_calculation_output',
      columns: [t.organizationId, t.dataMode, t.boundaryRevisionId, t.outputLineRevisionId],
      foreignColumns: [
        tcaCostLineRevisions.organizationId,
        tcaCostLineRevisions.dataMode,
        tcaCostLineRevisions.boundaryRevisionId,
        tcaCostLineRevisions.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_support_calculation_revision',
      sql`${t.schemaVersion}=1 and ${t.revisionNo}=1 and ${t.parentRevisionId} is null and ${t.id}<>${t.entityId}`,
    ),
    check('ck_support_calculation_mode', sql`${t.dataMode} in ('demo','customer')`),
    check(
      'ck_support_calculation_hash',
      sql`${t.payloadHash} ~ '^[a-f0-9]{64}$' and jsonb_typeof(${t.payload})='object'`,
    ),
  ],
)
export const tcaSupportChargeBaseLines = pgTable(
  'tca_support_charge_base_lines',
  {
    ...scope(),
    calculationId: uuid('calculation_id').notNull(),
    boundaryRevisionId: uuid('boundary_revision_id').notNull(),
    position: integer('position').notNull(),
    lineRevisionId: uuid('line_revision_id').notNull(),
    lineHash: text('line_hash').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.dataMode, t.calculationId, t.position] }),
    uniqueIndex('ux_support_base_line').on(
      t.organizationId,
      t.dataMode,
      t.calculationId,
      t.lineRevisionId,
    ),
    foreignKey({
      name: 'fk_support_base_owner',
      columns: [t.organizationId, t.dataMode, t.boundaryRevisionId, t.calculationId],
      foreignColumns: [
        tcaSupportChargeCalculations.organizationId,
        tcaSupportChargeCalculations.dataMode,
        tcaSupportChargeCalculations.boundaryRevisionId,
        tcaSupportChargeCalculations.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_support_base_line',
      columns: [t.organizationId, t.dataMode, t.boundaryRevisionId, t.lineRevisionId],
      foreignColumns: [
        tcaCostLineRevisions.organizationId,
        tcaCostLineRevisions.dataMode,
        tcaCostLineRevisions.boundaryRevisionId,
        tcaCostLineRevisions.id,
      ],
    }).onDelete('restrict'),
    check('ck_support_base_metadata', sql`${t.position}>=0 and ${t.lineHash} ~ '^[a-f0-9]{64}$'`),
  ],
)
export const tcaSupportChargeDependencies = pgTable(
  'tca_support_charge_dependencies',
  {
    ...scope(),
    calculationId: uuid('calculation_id').notNull(),
    boundaryRevisionId: uuid('boundary_revision_id').notNull(),
    position: integer('position').notNull(),
    dependencyCalculationId: uuid('dependency_calculation_id').notNull(),
    dependencyHash: text('dependency_hash').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.dataMode, t.calculationId, t.position] }),
    uniqueIndex('ux_support_dependency').on(
      t.organizationId,
      t.dataMode,
      t.calculationId,
      t.dependencyCalculationId,
    ),
    foreignKey({
      name: 'fk_support_dependency_owner',
      columns: [t.organizationId, t.dataMode, t.boundaryRevisionId, t.calculationId],
      foreignColumns: [
        tcaSupportChargeCalculations.organizationId,
        tcaSupportChargeCalculations.dataMode,
        tcaSupportChargeCalculations.boundaryRevisionId,
        tcaSupportChargeCalculations.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_support_dependency_source',
      columns: [t.organizationId, t.dataMode, t.boundaryRevisionId, t.dependencyCalculationId],
      foreignColumns: [
        tcaSupportChargeCalculations.organizationId,
        tcaSupportChargeCalculations.dataMode,
        tcaSupportChargeCalculations.boundaryRevisionId,
        tcaSupportChargeCalculations.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_support_dependency_metadata',
      sql`${t.position}>=0 and ${t.calculationId}<>${t.dependencyCalculationId} and ${t.dependencyHash} ~ '^[a-f0-9]{64}$'`,
    ),
  ],
)
