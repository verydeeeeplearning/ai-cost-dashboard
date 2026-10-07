import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  integer,
  timestamp,
  jsonb,
  numeric,
  uniqueIndex,
  index,
  check,
  foreignKey,
  type PgTableExtraConfigValue,
} from 'drizzle-orm/pg-core'
import { organizations, users } from './identity'
import { businessServices, businessServiceRevisions } from './enterprise-context'
import { measurementDatasetRevisions } from './enterprise-measurements'
import { calculationRuns } from './projects'
export const enterpriseOperatingRecords = pgTable(
  'enterprise_operating_records',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id),
    dataMode: text('data_mode').notNull(),
    kind: text('kind').notNull(),
    serviceId: uuid('service_id').notNull(),
    currentRevisionId: uuid('current_revision_id'),
    generation: integer('generation').notNull().default(0),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (t): PgTableExtraConfigValue[] => [
    uniqueIndex('ux_operating_scope').on(t.organizationId, t.dataMode, t.id),
    uniqueIndex('ux_operating_owner').on(t.organizationId, t.dataMode, t.id, t.serviceId, t.kind),
    index('ix_operating_service_updated').on(
      t.organizationId,
      t.dataMode,
      t.serviceId,
      t.updatedAt.desc(),
      t.id,
    ),
    check('ck_operating_mode', sql`${t.dataMode} in ('demo','customer')`),
    check('ck_operating_head', sql`(${t.currentRevisionId} is null)=(${t.generation}=0)`),
    check('ck_operating_generation', sql`${t.generation}>=0 and ${t.updatedAt}>=${t.createdAt}`),
    check(
      'ck_operating_kind',
      sql`${t.kind} in ('operating_model','demand_policy','redeployment_plan')`,
    ),
    foreignKey({
      name: 'fk_operating_head',
      columns: [t.organizationId, t.dataMode, t.id, t.currentRevisionId],
      foreignColumns: [
        enterpriseOperatingRevisions.organizationId,
        enterpriseOperatingRevisions.dataMode,
        enterpriseOperatingRevisions.entityId,
        enterpriseOperatingRevisions.id,
      ],
    }),
    foreignKey({
      columns: [t.organizationId, t.serviceId, t.dataMode],
      foreignColumns: [
        businessServices.organizationId,
        businessServices.id,
        businessServices.dataMode,
      ],
    }),
  ],
)
export const enterpriseOperatingRevisions = pgTable(
  'enterprise_operating_revisions',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    entityId: uuid('entity_id').notNull(),
    kind: text('kind').notNull(),
    serviceId: uuid('service_id').notNull(),
    serviceRevisionId: uuid('service_revision_id').notNull(),
    operatingRevisionId: uuid('operating_revision_id'),
    laborDatasetRevisionId: uuid('labor_dataset_revision_id'),
    revisionNo: integer('revision_no').notNull(),
    parentRevisionId: uuid('parent_revision_id'),
    schemaVersion: integer('schema_version').notNull(),
    payloadHash: text('payload_hash').notNull(),
    payload: jsonb('payload').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t): PgTableExtraConfigValue[] => [
    uniqueIndex('ux_operating_revision_scope').on(t.organizationId, t.dataMode, t.entityId, t.id),
    uniqueIndex('ux_operating_revision_service').on(
      t.organizationId,
      t.dataMode,
      t.id,
      t.serviceId,
    ),
    uniqueIndex('ux_operating_revision_no').on(
      t.organizationId,
      t.dataMode,
      t.entityId,
      t.revisionNo,
    ),
    foreignKey({
      columns: [t.organizationId, t.dataMode, t.entityId, t.serviceId, t.kind],
      foreignColumns: [
        enterpriseOperatingRecords.organizationId,
        enterpriseOperatingRecords.dataMode,
        enterpriseOperatingRecords.id,
        enterpriseOperatingRecords.serviceId,
        enterpriseOperatingRecords.kind,
      ],
    }),
    foreignKey({
      columns: [t.organizationId, t.serviceId, t.dataMode, t.serviceRevisionId],
      foreignColumns: [
        businessServiceRevisions.organizationId,
        businessServiceRevisions.serviceId,
        businessServiceRevisions.dataMode,
        businessServiceRevisions.id,
      ],
    }),
    foreignKey({
      columns: [t.organizationId, t.dataMode, t.serviceId, t.laborDatasetRevisionId],
      foreignColumns: [
        measurementDatasetRevisions.organizationId,
        measurementDatasetRevisions.dataMode,
        measurementDatasetRevisions.serviceId,
        measurementDatasetRevisions.id,
      ],
    }),
    check('ck_operating_revision_parent', sql`(${t.revisionNo}=1)=(${t.parentRevisionId} is null)`),
    check(
      'ck_operating_revision_header',
      sql`${t.revisionNo}>=1 and ${t.schemaVersion}=1 and ${t.id}<>${t.entityId} and ${t.id} is distinct from ${t.parentRevisionId} and jsonb_typeof(${t.payload})='object'`,
    ),
    check(
      'ck_operating_revision_model',
      sql`(${t.kind}='operating_model')=(${t.operatingRevisionId} is null)`,
    ),
    foreignKey({
      name: 'fk_operating_parent',
      columns: [t.organizationId, t.dataMode, t.entityId, t.parentRevisionId],
      foreignColumns: [t.organizationId, t.dataMode, t.entityId, t.id],
    }),
    foreignKey({
      name: 'fk_operating_model',
      columns: [t.organizationId, t.dataMode, t.operatingRevisionId, t.serviceId],
      foreignColumns: [t.organizationId, t.dataMode, t.id, t.serviceId],
    }),
    check('ck_operating_hash', sql`${t.payloadHash} ~ '^[a-f0-9]{64}$'`),
  ],
)
export const enterpriseRedeploymentEvents = pgTable(
  'enterprise_redeployment_events',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    planId: uuid('plan_id').notNull(),
    planRevisionId: uuid('plan_revision_id').notNull(),
    capacitySourceId: text('capacity_source_id').notNull(),
    roleId: text('role_id').notNull(),
    targetServiceId: uuid('target_service_id').notNull(),
    targetServiceRevisionId: uuid('target_service_revision_id').notNull(),
    minutes: numeric('minutes').notNull(),
    stage: text('stage').notNull(),
    previousEventId: uuid('previous_event_id'),
    calculationRunId: uuid('calculation_run_id'),
    operationalExecutionRevisionId: uuid('operational_execution_revision_id'),
    laborDatasetRevisionId: uuid('labor_dataset_revision_id'),
    claimBasis: text('claim_basis').notNull(),
    payload: jsonb('payload').notNull(),
  },
  (t) => [
    uniqueIndex('ux_redeployment_event_scope').on(t.organizationId, t.dataMode, t.planId, t.id),
    uniqueIndex('ux_redeployment_event_next').on(t.previousEventId),
    foreignKey({
      columns: [t.organizationId, t.dataMode, t.planId, t.planRevisionId],
      foreignColumns: [
        enterpriseOperatingRevisions.organizationId,
        enterpriseOperatingRevisions.dataMode,
        enterpriseOperatingRevisions.entityId,
        enterpriseOperatingRevisions.id,
      ],
    }),
    foreignKey({
      columns: [t.organizationId, t.targetServiceId, t.dataMode, t.targetServiceRevisionId],
      foreignColumns: [
        businessServiceRevisions.organizationId,
        businessServiceRevisions.serviceId,
        businessServiceRevisions.dataMode,
        businessServiceRevisions.id,
      ],
    }),
    foreignKey({
      columns: [t.organizationId, t.dataMode, t.targetServiceId, t.laborDatasetRevisionId],
      foreignColumns: [
        measurementDatasetRevisions.organizationId,
        measurementDatasetRevisions.dataMode,
        measurementDatasetRevisions.serviceId,
        measurementDatasetRevisions.id,
      ],
    }),
    check('ck_redeployment_minutes', sql`${t.minutes}>=0`),
    check(
      'ck_redeployment_tokens',
      sql`length(${t.capacitySourceId})>0 and length(${t.roleId})>0 and jsonb_typeof(${t.payload})='object'`,
    ),
    check(
      'ck_redeployment_stage',
      sql`${t.stage} in ('planned','assignment_confirmed','executed','observed') and (${t.stage}='planned')=(${t.previousEventId} is null)`,
    ),
    check(
      'ck_redeployment_claim',
      sql`${t.claimBasis} in ('planned','synthetic','actual') and (${t.claimBasis}<>'actual' or (${t.dataMode}='customer' and ${t.stage}='observed' and ${t.operationalExecutionRevisionId} is not null and ${t.laborDatasetRevisionId} is not null))`,
    ),
    check(
      'ck_redeployment_execution',
      sql`${t.stage} not in ('executed','observed') or ((${t.calculationRunId} is null)<>(${t.operationalExecutionRevisionId} is null))`,
    ),
    check(
      'ck_redeployment_observed',
      sql`${t.stage}<>'observed' or ${t.laborDatasetRevisionId} is not null`,
    ),
    foreignKey({
      name: 'fk_redeployment_previous',
      columns: [t.organizationId, t.dataMode, t.planId, t.previousEventId],
      foreignColumns: [t.organizationId, t.dataMode, t.planId, t.id],
    }),
    foreignKey({
      name: 'fk_redeployment_calculation_run',
      columns: [t.organizationId, t.calculationRunId],
      foreignColumns: [calculationRuns.organizationId, calculationRuns.id],
    }),
  ],
)
