import { sql } from 'drizzle-orm'
import {
  check,
  foreignKey,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  customType,
  type PgTableExtraConfigValue,
} from 'drizzle-orm/pg-core'
import { businessServices } from './enterprise-context'
import { users } from './identity'
import { tcaLedgerRevisions } from './tca-ledger'
import { outcomeDefinitionRevisions, measurementDatasetRevisions } from './enterprise-measurements'
const bytea = customType<{ data: Uint8Array }>({ dataType: () => 'bytea' })
const scope = () => ({
  id: uuid('id').primaryKey(),
  organizationId: uuid('organization_id').notNull(),
  dataMode: text('data_mode').notNull(),
  serviceId: uuid('service_id').notNull(),
})
export const observationEntities = pgTable(
  'observation_entities',
  {
    ...scope(),
    recordKind: text('record_kind').notNull(),
    currentRevisionId: uuid('current_revision_id'),
    generation: integer('generation').notNull().default(0),
    conditionRevisionId: uuid('condition_revision_id'),
    targetRevisionId: uuid('target_revision_id'),
    causeKey: text('cause_key'),
  },
  (t): PgTableExtraConfigValue[] => [
    check(
      'observation_entities_record_kind_check',
      sql`${t.recordKind} in ('value_claim','review_condition','review_signal','customer_segment','commercial_plan','revenue_dataset','economic_evaluation','execution_observation')`,
    ),
    check('ck_observation_entity_mode', sql`${t.dataMode} in ('demo','customer')`),
    check('ck_observation_entity_generation', sql`${t.generation}>=0`),
    foreignKey({
      name: 'fk_observation_current',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.recordKind, t.id, t.currentRevisionId],
      foreignColumns: [
        observationRevisions.organizationId,
        observationRevisions.dataMode,
        observationRevisions.serviceId,
        observationRevisions.recordKind,
        observationRevisions.entityId,
        observationRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_observation_condition',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.conditionRevisionId],
      foreignColumns: [
        observationRevisions.organizationId,
        observationRevisions.dataMode,
        observationRevisions.serviceId,
        observationRevisions.id,
      ],
    }).onDelete('restrict'),
    uniqueIndex('ux_observation_signal_cause')
      .on(t.organizationId, t.dataMode, t.conditionRevisionId, t.targetRevisionId, t.causeKey)
      .where(sql`${t.recordKind}='review_signal'`),
    uniqueIndex('ux_observation_entity_owner').on(
      t.organizationId,
      t.dataMode,
      t.serviceId,
      t.recordKind,
      t.id,
    ),
    uniqueIndex('ux_observation_entity_scope').on(t.organizationId, t.dataMode, t.serviceId, t.id),
    check('ck_observation_entity_head', sql`(${t.currentRevisionId} is null)=(${t.generation}=0)`),
    foreignKey({
      name: 'fk_observation_service',
      columns: [t.organizationId, t.serviceId, t.dataMode],
      foreignColumns: [
        businessServices.organizationId,
        businessServices.id,
        businessServices.dataMode,
      ],
    }).onDelete('restrict'),
  ],
)
export const observationRevenueImports = pgTable(
  'observation_revenue_imports',
  {
    ...scope(),
    definitionRevisionId: uuid('definition_revision_id').notNull(),
    segmentRevisionId: uuid('segment_revision_id').notNull(),
    mappingRevisionId: uuid('mapping_revision_id').notNull(),
    sourceHash: text('source_hash').notNull(),
    parserVersion: text('parser_version').notNull(),
    rawBytes: bytea('raw_bytes').notNull(),
    payload: jsonb('payload').notNull(),
    state: text('state').notNull(),
    generation: integer('generation').notNull().default(0),
    validationHash: text('validation_hash'),
  },
  (t): PgTableExtraConfigValue[] => [
    check('ck_observation_revenue_mode', sql`${t.dataMode} in ('demo','customer')`),
    check(
      'ck_observation_revenue_state',
      sql`${t.state} in ('preview','validated','confirmed','rejected')`,
    ),
    check('ck_observation_revenue_generation', sql`${t.generation}>=0`),
    check(
      'ck_observation_revenue_hash',
      sql`${t.sourceHash} ~ '^[a-f0-9]{64}$' and (${t.validationHash} is null or ${t.validationHash} ~ '^[a-f0-9]{64}$')`,
    ),
    check('ck_observation_revenue_bytes', sql`octet_length(${t.rawBytes})<=5242880`),
    foreignKey({
      name: 'fk_observation_revenue_service',
      columns: [t.organizationId, t.serviceId, t.dataMode],
      foreignColumns: [
        businessServices.organizationId,
        businessServices.id,
        businessServices.dataMode,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_observation_revenue_definition',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.definitionRevisionId],
      foreignColumns: [
        outcomeDefinitionRevisions.organizationId,
        outcomeDefinitionRevisions.dataMode,
        outcomeDefinitionRevisions.serviceId,
        outcomeDefinitionRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_observation_revenue_segment',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.segmentRevisionId],
      foreignColumns: [
        observationRevisions.organizationId,
        observationRevisions.dataMode,
        observationRevisions.serviceId,
        observationRevisions.id,
      ],
    }).onDelete('restrict'),
    uniqueIndex('ux_observation_revenue_source').on(
      t.organizationId,
      t.dataMode,
      t.serviceId,
      t.sourceHash,
      t.mappingRevisionId,
    ),
    uniqueIndex('ux_observation_revenue_scope').on(t.organizationId, t.dataMode, t.serviceId, t.id),
  ],
)
export const observationRevisions = pgTable(
  'observation_revisions',
  {
    ...scope(),
    recordKind: text('record_kind').notNull(),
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
    definitionRevisionId: uuid('definition_revision_id'),
    segmentRevisionId: uuid('segment_revision_id'),
    conditionRevisionId: uuid('condition_revision_id'),
    sourceImportId: uuid('source_import_id'),
    costLedgerRevisionId: uuid('cost_ledger_revision_id'),
    boundaryRevisionId: uuid('boundary_revision_id'),
    outcomeDatasetRevisionId: uuid('outcome_dataset_revision_id'),
  },
  (t): PgTableExtraConfigValue[] => [
    check(
      'ck_observation_revision_no',
      sql`${t.revisionNo}>=1 and (${t.revisionNo}=1)=(${t.parentRevisionId} is null)`,
    ),
    check('ck_observation_revision_schema', sql`${t.schemaVersion}=1`),
    check('ck_observation_revision_hash', sql`${t.payloadHash} ~ '^[a-f0-9]{64}$'`),
    foreignKey({
      name: 'fk_observation_parent',
      columns: [
        t.organizationId,
        t.dataMode,
        t.serviceId,
        t.recordKind,
        t.entityId,
        t.parentRevisionId,
      ],
      foreignColumns: [
        observationRevisions.organizationId,
        observationRevisions.dataMode,
        observationRevisions.serviceId,
        observationRevisions.recordKind,
        observationRevisions.entityId,
        observationRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_observation_definition',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.definitionRevisionId],
      foreignColumns: [
        outcomeDefinitionRevisions.organizationId,
        outcomeDefinitionRevisions.dataMode,
        outcomeDefinitionRevisions.serviceId,
        outcomeDefinitionRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_observation_segment',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.segmentRevisionId],
      foreignColumns: [
        observationRevisions.organizationId,
        observationRevisions.dataMode,
        observationRevisions.serviceId,
        observationRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_observation_revision_condition',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.conditionRevisionId],
      foreignColumns: [
        observationRevisions.organizationId,
        observationRevisions.dataMode,
        observationRevisions.serviceId,
        observationRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_observation_import',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.sourceImportId],
      foreignColumns: [
        observationRevenueImports.organizationId,
        observationRevenueImports.dataMode,
        observationRevenueImports.serviceId,
        observationRevenueImports.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_observation_economic_cost',
      columns: [t.organizationId, t.dataMode, t.costLedgerRevisionId, t.boundaryRevisionId],
      foreignColumns: [
        tcaLedgerRevisions.organizationId,
        tcaLedgerRevisions.dataMode,
        tcaLedgerRevisions.id,
        tcaLedgerRevisions.boundaryRevisionId,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_observation_economic_outcome',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.outcomeDatasetRevisionId],
      foreignColumns: [
        measurementDatasetRevisions.organizationId,
        measurementDatasetRevisions.dataMode,
        measurementDatasetRevisions.serviceId,
        measurementDatasetRevisions.id,
      ],
    }).onDelete('restrict'),
    uniqueIndex('ux_observation_revision_owner').on(
      t.organizationId,
      t.dataMode,
      t.serviceId,
      t.recordKind,
      t.entityId,
      t.id,
    ),
    uniqueIndex('ux_observation_revision_scope').on(
      t.organizationId,
      t.dataMode,
      t.serviceId,
      t.id,
    ),
    uniqueIndex('ux_observation_revision_no').on(t.entityId, t.revisionNo),
    uniqueIndex('ux_execution_observation_correction')
      .on(t.organizationId, t.dataMode, sql`(${t.payload}->>'correctsObservationRevisionId')`)
      .where(
        sql`${t.recordKind}='execution_observation' and ${t.payload}->>'correctsObservationRevisionId' is not null`,
      ),
    foreignKey({
      name: 'fk_observation_revision_entity',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.recordKind, t.entityId],
      foreignColumns: [
        observationEntities.organizationId,
        observationEntities.dataMode,
        observationEntities.serviceId,
        observationEntities.recordKind,
        observationEntities.id,
      ],
    }).onDelete('restrict'),
  ],
)

export const observationEconomicValueRevisions = pgTable(
  'observation_economic_value_revisions',
  {
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    serviceId: uuid('service_id').notNull(),
    economicRevisionId: uuid('economic_revision_id').notNull(),
    valueRevisionId: uuid('value_revision_id').notNull(),
    position: integer('position').notNull(),
  },
  (t): PgTableExtraConfigValue[] => [
    uniqueIndex('ux_observation_economic_position').on(t.economicRevisionId, t.position),
    uniqueIndex('ux_observation_economic_value').on(t.economicRevisionId, t.valueRevisionId),
    foreignKey({
      name: 'fk_observation_economic_value_run',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.economicRevisionId],
      foreignColumns: [
        observationRevisions.organizationId,
        observationRevisions.dataMode,
        observationRevisions.serviceId,
        observationRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_observation_economic_value_claim',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.valueRevisionId],
      foreignColumns: [
        observationRevisions.organizationId,
        observationRevisions.dataMode,
        observationRevisions.serviceId,
        observationRevisions.id,
      ],
    }).onDelete('restrict'),
  ],
)
