import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  timestamp,
  jsonb,
  primaryKey,
  uniqueIndex,
  foreignKey,
  check,
} from 'drizzle-orm/pg-core'
import { users } from './identity'
import { projects, scenarios, scenarioRevisions, calculationRuns } from './projects'
import { projectWorkloadRegistrationRevisions } from './enterprise-workload-mapping'
const scope = () => ({
  organizationId: uuid('organization_id').notNull(),
  dataMode: text('data_mode').notNull(),
})
export const tcaLegacyPlanProjections = pgTable(
  'tca_legacy_plan_projections',
  {
    id: uuid('id').primaryKey(),
    ...scope(),
    projectId: uuid('project_id').notNull(),
    scenarioId: uuid('scenario_id').notNull(),
    scenarioRevisionId: uuid('scenario_revision_id').notNull(),
    sourceRunId: uuid('source_run_id').notNull(),
    selection: text('selection').notNull(),
    projectionArtifactHash: text('projection_artifact_hash').notNull(),
    payloadHash: text('payload_hash').notNull(),
    payload: jsonb('payload').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex('ux_legacy_projection_scope').on(t.organizationId, t.dataMode, t.id),
    foreignKey({
      name: 'fk_legacy_projection_project',
      columns: [t.organizationId, t.projectId],
      foreignColumns: [projects.organizationId, projects.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_legacy_projection_scenario',
      columns: [t.projectId, t.scenarioId],
      foreignColumns: [scenarios.projectId, scenarios.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_legacy_projection_revision',
      columns: [t.scenarioId, t.scenarioRevisionId],
      foreignColumns: [scenarioRevisions.scenarioId, scenarioRevisions.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_legacy_projection_run_org',
      columns: [t.organizationId, t.sourceRunId],
      foreignColumns: [calculationRuns.organizationId, calculationRuns.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_legacy_projection_run_revision',
      columns: [t.scenarioRevisionId, t.sourceRunId],
      foreignColumns: [calculationRuns.revisionId, calculationRuns.id],
    }).onDelete('restrict'),
    check('ck_legacy_projection_mode', sql`${t.dataMode} in ('demo','customer')`),
    check('ck_legacy_projection_selection', sql`${t.selection} in ('selected','baseline')`),
    check(
      'ck_legacy_projection_hash',
      sql`${t.payloadHash} ~ '^[a-f0-9]{64}$' and ${t.projectionArtifactHash} ~ '^[a-f0-9]{64}$'`,
    ),
  ],
)
export const tcaLegacyProjectionRows = pgTable(
  'tca_legacy_projection_rows',
  {
    ...scope(),
    projectionId: uuid('projection_id').notNull(),
    rowKey: text('row_key').notNull(),
    economicEventId: uuid('economic_event_id').notNull(),
    payload: jsonb('payload').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.dataMode, t.projectionId, t.rowKey] }),
    foreignKey({
      name: 'fk_legacy_row_projection',
      columns: [t.organizationId, t.dataMode, t.projectionId],
      foreignColumns: [
        tcaLegacyPlanProjections.organizationId,
        tcaLegacyPlanProjections.dataMode,
        tcaLegacyPlanProjections.id,
      ],
    }).onDelete('restrict'),
    check('ck_legacy_row_hash', sql`${t.rowKey} ~ '^[a-f0-9]{64}$'`),
  ],
)
export const tcaLegacyProjectionClassifications = pgTable(
  'tca_legacy_projection_classifications',
  {
    ...scope(),
    projectionId: uuid('projection_id').notNull(),
    registrationRevisionId: uuid('registration_revision_id')
      .notNull()
      .references(() => projectWorkloadRegistrationRevisions.id, { onDelete: 'restrict' }),
    registrationHash: text('registration_hash').notNull(),
  },
  (t) => [
    primaryKey({
      columns: [t.organizationId, t.dataMode, t.projectionId, t.registrationRevisionId],
    }),
    foreignKey({
      name: 'fk_legacy_class_projection',
      columns: [t.organizationId, t.dataMode, t.projectionId],
      foreignColumns: [
        tcaLegacyPlanProjections.organizationId,
        tcaLegacyPlanProjections.dataMode,
        tcaLegacyPlanProjections.id,
      ],
    }).onDelete('restrict'),
    check('ck_legacy_class_hash', sql`${t.registrationHash} ~ '^[a-f0-9]{64}$'`),
  ],
)
