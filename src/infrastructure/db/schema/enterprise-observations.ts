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
} from 'drizzle-orm/pg-core'
import { businessServices } from './enterprise-context'
import { users } from './identity'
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
  (t) => [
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
  (t) => [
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
  (t) => [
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
  (t) => [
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
