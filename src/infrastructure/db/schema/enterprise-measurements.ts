import { sql } from 'drizzle-orm'
import {
  check,
  boolean,
  customType,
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
import { businessServices, businessServiceRevisions } from './enterprise-context'
import { users } from './identity'
const bytes = customType<{ data: Buffer }>({ dataType: () => 'bytea' })
const metadata = {
  id: () => uuid('id').primaryKey(),
  organizationId: () => uuid('organization_id').notNull(),
  dataMode: () => text('data_mode').notNull(),
  serviceId: () => uuid('service_id').notNull(),
  entityId: () => uuid('entity_id').notNull(),
  revisionNo: () => integer('revision_no').notNull(),
  parentRevisionId: () => uuid('parent_revision_id'),
  schemaVersion: () => integer('schema_version').notNull(),
  payloadHash: () => text('payload_hash').notNull(),
  payload: () => jsonb('payload').notNull(),
  createdBy: () =>
    uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
  createdAt: () => timestamp('created_at', { withTimezone: true }).notNull(),
}
export const outcomeDefinitionRevisions = pgTable(
  'outcome_definition_revisions',
  {
    id: metadata.id(),
    organizationId: metadata.organizationId(),
    dataMode: metadata.dataMode(),
    serviceId: metadata.serviceId(),
    entityId: metadata.entityId(),
    revisionNo: metadata.revisionNo(),
    parentRevisionId: metadata.parentRevisionId(),
    schemaVersion: metadata.schemaVersion(),
    payloadHash: metadata.payloadHash(),
    payload: metadata.payload(),
    createdBy: metadata.createdBy(),
    createdAt: metadata.createdAt(),
    status: text('status').notNull(),
    outcomeKind: text('outcome_kind').notNull(),
    outcomeUnit: text('outcome_unit').notNull(),
    unit: text('unit').notNull(),
    populationId: text('population_id').notNull(),
    periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
    periodEnd: timestamp('period_end', { withTimezone: true }).notNull(),
    timeZone: text('time_zone').notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_outcome_definition_service',
      columns: [t.organizationId, t.serviceId, t.dataMode],
      foreignColumns: [
        businessServices.organizationId,
        businessServices.id,
        businessServices.dataMode,
      ],
    }).onDelete('restrict'),
    uniqueIndex('ux_outcome_definition_scope').on(t.organizationId, t.dataMode, t.serviceId, t.id),
    uniqueIndex('ux_outcome_definition_parent').on(t.organizationId, t.dataMode, t.entityId, t.id),
    uniqueIndex('ux_outcome_definition_number').on(t.organizationId, t.entityId, t.revisionNo),
    check('ck_outcome_definition_version', sql`${t.schemaVersion}=1 and ${t.revisionNo}>=1`),
    check('ck_outcome_definition_parent', sql`(${t.revisionNo}=1)=(${t.parentRevisionId} is null)`),
    check('ck_outcome_definition_hash', sql`${t.payloadHash} ~ '^[a-f0-9]{64}$'`),
    check('ck_outcome_definition_period', sql`${t.periodStart}<${t.periodEnd}`),
    check(
      'ck_outcome_definition_status',
      sql`${t.status} in ('draft','complete') and ${t.outcomeKind} in ('joint_quality_slo','completion','draft_acceptance') and ${t.unit} in ('item','request')`,
    ),
  ],
)
export const workloadRequirementRevisions = pgTable(
  'workload_requirement_revisions',
  {
    id: metadata.id(),
    organizationId: metadata.organizationId(),
    dataMode: metadata.dataMode(),
    serviceId: metadata.serviceId(),
    entityId: metadata.entityId(),
    revisionNo: metadata.revisionNo(),
    parentRevisionId: metadata.parentRevisionId(),
    schemaVersion: metadata.schemaVersion(),
    payloadHash: metadata.payloadHash(),
    payload: metadata.payload(),
    createdBy: metadata.createdBy(),
    createdAt: metadata.createdAt(),
    definitionRevisionId: uuid('definition_revision_id').notNull(),
    status: text('status').notNull(),
    unit: text('unit').notNull(),
    populationId: text('population_id').notNull(),
    periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
    periodEnd: timestamp('period_end', { withTimezone: true }).notNull(),
    timeZone: text('time_zone').notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_requirement_definition',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.definitionRevisionId],
      foreignColumns: [
        outcomeDefinitionRevisions.organizationId,
        outcomeDefinitionRevisions.dataMode,
        outcomeDefinitionRevisions.serviceId,
        outcomeDefinitionRevisions.id,
      ],
    }).onDelete('restrict'),
    uniqueIndex('ux_requirement_scope').on(t.organizationId, t.dataMode, t.serviceId, t.id),
    uniqueIndex('ux_requirement_parent').on(t.organizationId, t.dataMode, t.entityId, t.id),
    uniqueIndex('ux_requirement_number').on(t.organizationId, t.entityId, t.revisionNo),
    check('ck_requirement_version', sql`${t.schemaVersion}=1 and ${t.revisionNo}>=1`),
    check('ck_requirement_parent', sql`(${t.revisionNo}=1)=(${t.parentRevisionId} is null)`),
    check('ck_requirement_hash', sql`${t.payloadHash} ~ '^[a-f0-9]{64}$'`),
    check('ck_requirement_status', sql`${t.status} in ('draft','complete')`),
  ],
)
export const businessServiceOutcomeDefinitions = pgTable(
  'business_service_outcome_definitions',
  {
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    serviceId: uuid('service_id').notNull(),
    serviceRevisionId: uuid('service_revision_id').notNull(),
    definitionRevisionId: uuid('definition_revision_id').notNull(),
  },
  (t) => [
    primaryKey({
      name: 'pk_service_outcome_definition',
      columns: [t.serviceRevisionId, t.definitionRevisionId],
    }),
    foreignKey({
      name: 'fk_service_outcome_owner',
      columns: [t.organizationId, t.serviceId, t.dataMode, t.serviceRevisionId],
      foreignColumns: [
        businessServiceRevisions.organizationId,
        businessServiceRevisions.serviceId,
        businessServiceRevisions.dataMode,
        businessServiceRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_service_outcome_definition',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.definitionRevisionId],
      foreignColumns: [
        outcomeDefinitionRevisions.organizationId,
        outcomeDefinitionRevisions.dataMode,
        outcomeDefinitionRevisions.serviceId,
        outcomeDefinitionRevisions.id,
      ],
    }).onDelete('restrict'),
  ],
)
export const businessServiceRequirements = pgTable(
  'business_service_requirements',
  {
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    serviceId: uuid('service_id').notNull(),
    serviceRevisionId: uuid('service_revision_id').primaryKey(),
    requirementRevisionId: uuid('requirement_revision_id').notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_service_requirement_owner',
      columns: [t.organizationId, t.serviceId, t.dataMode, t.serviceRevisionId],
      foreignColumns: [
        businessServiceRevisions.organizationId,
        businessServiceRevisions.serviceId,
        businessServiceRevisions.dataMode,
        businessServiceRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_service_requirement_revision',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.requirementRevisionId],
      foreignColumns: [
        workloadRequirementRevisions.organizationId,
        workloadRequirementRevisions.dataMode,
        workloadRequirementRevisions.serviceId,
        workloadRequirementRevisions.id,
      ],
    }).onDelete('restrict'),
  ],
)
export const measurementImports = pgTable(
  'measurement_imports',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    serviceId: uuid('service_id').notNull(),
    definitionRevisionId: uuid('definition_revision_id').notNull(),
    measurementKind: text('measurement_kind').notNull(),
    sourceHash: text('source_hash').notNull(),
    mappingRevisionId: uuid('mapping_revision_id').notNull(),
    state: text('state').notNull(),
    generation: integer('generation').notNull(),
    validationHash: text('validation_hash'),
    rawBytes: bytes('raw_bytes').notNull(),
    payload: jsonb('payload').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex('ux_measurement_import_source').on(
      t.organizationId,
      t.dataMode,
      t.serviceId,
      t.measurementKind,
      t.sourceHash,
      t.mappingRevisionId,
    ),
    uniqueIndex('ux_measurement_import_scope').on(t.organizationId, t.dataMode, t.serviceId, t.id),
    foreignKey({
      name: 'fk_measurement_import_definition',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.definitionRevisionId],
      foreignColumns: [
        outcomeDefinitionRevisions.organizationId,
        outcomeDefinitionRevisions.dataMode,
        outcomeDefinitionRevisions.serviceId,
        outcomeDefinitionRevisions.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_measurement_import_state',
      sql`${t.state} in ('preview','validated','confirmed','rejected') and ${t.generation}>=0`,
    ),
    check('ck_measurement_import_kind', sql`${t.measurementKind} in ('outcome','quality','labor')`),
    check('ck_measurement_import_hash', sql`${t.sourceHash} ~ '^[a-f0-9]{64}$'`),
  ],
)
export const measurementDatasets = pgTable(
  'measurement_datasets',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    serviceId: uuid('service_id').notNull(),
    definitionRevisionId: uuid('definition_revision_id').notNull(),
    measurementKind: text('measurement_kind').notNull(),
    populationId: text('population_id').notNull(),
    unit: text('unit').notNull(),
    cohortId: text('cohort_id').notNull(),
    periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
    periodEnd: timestamp('period_end', { withTimezone: true }).notNull(),
    timeZone: text('time_zone').notNull(),
    currentRevisionId: uuid('current_revision_id'),
    generation: integer('generation').notNull().default(0),
  },
  (t) => [
    uniqueIndex('ux_measurement_dataset_scope').on(t.organizationId, t.dataMode, t.serviceId, t.id),
    uniqueIndex('ux_measurement_dataset_window').on(
      t.organizationId,
      t.dataMode,
      t.serviceId,
      t.definitionRevisionId,
      t.measurementKind,
      t.populationId,
      t.cohortId,
      t.periodStart,
      t.periodEnd,
      t.timeZone,
      t.unit,
    ),
    foreignKey({
      name: 'fk_measurement_dataset_definition',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.definitionRevisionId],
      foreignColumns: [
        outcomeDefinitionRevisions.organizationId,
        outcomeDefinitionRevisions.dataMode,
        outcomeDefinitionRevisions.serviceId,
        outcomeDefinitionRevisions.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_measurement_dataset_head',
      sql`(${t.currentRevisionId} is null)=(${t.generation}=0) and ${t.generation}>=0`,
    ),
  ],
)
export const measurementDatasetRevisions = pgTable(
  'measurement_dataset_revisions',
  {
    id: metadata.id(),
    organizationId: metadata.organizationId(),
    dataMode: metadata.dataMode(),
    serviceId: metadata.serviceId(),
    entityId: metadata.entityId(),
    revisionNo: metadata.revisionNo(),
    parentRevisionId: metadata.parentRevisionId(),
    schemaVersion: metadata.schemaVersion(),
    payloadHash: metadata.payloadHash(),
    payload: metadata.payload(),
    createdBy: metadata.createdBy(),
    createdAt: metadata.createdAt(),
    definitionRevisionId: uuid('definition_revision_id').notNull(),
    sourceImportId: uuid('source_import_id').notNull(),
    sourceHash: text('source_hash').notNull(),
    mappingRevisionId: uuid('mapping_revision_id').notNull(),
    supersedesRevisionId: uuid('supersedes_revision_id'),
    datumBasis: text('datum_basis').notNull(),
    syntheticDependency: boolean('synthetic_dependency').notNull(),
  },
  (t) => [
    uniqueIndex('ux_measurement_dataset_revision_owner').on(
      t.organizationId,
      t.dataMode,
      t.entityId,
      t.id,
    ),
    uniqueIndex('ux_measurement_dataset_revision_scope').on(
      t.organizationId,
      t.dataMode,
      t.serviceId,
      t.id,
    ),
    uniqueIndex('ux_measurement_dataset_revision_no').on(
      t.organizationId,
      t.entityId,
      t.revisionNo,
    ),
    foreignKey({
      name: 'fk_measurement_revision_dataset',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.entityId],
      foreignColumns: [
        measurementDatasets.organizationId,
        measurementDatasets.dataMode,
        measurementDatasets.serviceId,
        measurementDatasets.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_measurement_revision_import',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.sourceImportId],
      foreignColumns: [
        measurementImports.organizationId,
        measurementImports.dataMode,
        measurementImports.serviceId,
        measurementImports.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_measurement_revision_definition',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.definitionRevisionId],
      foreignColumns: [
        outcomeDefinitionRevisions.organizationId,
        outcomeDefinitionRevisions.dataMode,
        outcomeDefinitionRevisions.serviceId,
        outcomeDefinitionRevisions.id,
      ],
    }).onDelete('restrict'),
    check('ck_measurement_revision_version', sql`${t.schemaVersion}=1 and ${t.revisionNo}>=1`),
    check(
      'ck_measurement_revision_parent',
      sql`(${t.revisionNo}=1)=(${t.parentRevisionId} is null)`,
    ),
    check('ck_measurement_revision_hash', sql`${t.payloadHash} ~ '^[a-f0-9]{64}$'`),
    check(
      'ck_measurement_revision_basis',
      sql`${t.datumBasis} in ('assumed','observed') and not (${t.datumBasis}='observed' and (${t.syntheticDependency} or ${t.dataMode}='demo'))`,
    ),
  ],
)
