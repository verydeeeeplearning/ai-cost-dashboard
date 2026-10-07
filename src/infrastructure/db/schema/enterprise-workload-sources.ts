import { sql } from 'drizzle-orm'
import {
  check,
  foreignKey,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { projects, scenarioRevisions } from './projects'

/** 기존 프로젝트 업무의 안정 UUID입니다. 시나리오의 원래 템플릿 ID는 별도 대응에 보존합니다. */
export const projectWorkloads = pgTable(
  'project_workloads',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    projectId: uuid('project_id').notNull(),
    dataMode: text('data_mode').notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_project_workload_project',
      columns: [t.organizationId, t.projectId],
      foreignColumns: [projects.organizationId, projects.id],
    }).onDelete('restrict'),
    uniqueIndex('ux_project_workload_scope').on(t.organizationId, t.projectId, t.dataMode, t.id),
    check('ck_project_workload_mode', sql`${t.dataMode} in ('demo','customer')`),
  ],
)

/** 고정 시나리오 개정과 단위·기간·모집단을 명시한 대응입니다. 원본 시나리오는 변경하지 않습니다. */
export const projectWorkloadMappings = pgTable(
  'project_workload_mappings',
  {
    organizationId: uuid('organization_id').notNull(),
    projectId: uuid('project_id').notNull(),
    projectWorkloadId: uuid('project_workload_id').notNull(),
    scenarioRevisionId: uuid('scenario_revision_id').notNull(),
    dataMode: text('data_mode').notNull(),
    templateWorkloadId: text('template_workload_id').notNull(),
    sourceInputHash: text('source_input_hash').notNull(),
    quantity: text('quantity').notNull(),
    unit: text('unit').notNull(),
    periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
    periodEnd: timestamp('period_end', { withTimezone: true }).notNull(),
    timeZone: text('time_zone').notNull(),
    populationId: text('population_id').notNull(),
  },
  (t) => [
    primaryKey({
      name: 'pk_project_workload_mapping',
      columns: [t.organizationId, t.projectWorkloadId, t.scenarioRevisionId],
    }),
    uniqueIndex('ux_project_workload_mapping_scope').on(
      t.organizationId,
      t.projectId,
      t.dataMode,
      t.projectWorkloadId,
      t.scenarioRevisionId,
    ),
    uniqueIndex('ux_project_workload_mapping_template').on(
      t.organizationId,
      t.projectId,
      t.scenarioRevisionId,
      t.templateWorkloadId,
    ),
    foreignKey({
      name: 'fk_workload_mapping_owner',
      columns: [t.organizationId, t.projectId, t.dataMode, t.projectWorkloadId],
      foreignColumns: [
        projectWorkloads.organizationId,
        projectWorkloads.projectId,
        projectWorkloads.dataMode,
        projectWorkloads.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_workload_mapping_scenario',
      columns: [t.organizationId, t.scenarioRevisionId],
      foreignColumns: [scenarioRevisions.organizationId, scenarioRevisions.id],
    }).onDelete('restrict'),
    check('ck_workload_mapping_hash', sql`${t.sourceInputHash} ~ '^[a-f0-9]{64}$'`),
    check('ck_workload_mapping_quantity', sql`${t.quantity} ~ '^[0-9]+([.][0-9]{1,12})?$'`),
    check('ck_workload_mapping_period', sql`${t.periodStart} < ${t.periodEnd}`),
    check(
      'ck_workload_mapping_unit',
      sql`${t.unit} in ('item','request','token','gpu_hour','person_minute','person_hour')`,
    ),
    check(
      'ck_workload_mapping_template',
      sql`char_length(btrim(${t.templateWorkloadId})) between 1 and 200`,
    ),
  ],
)
