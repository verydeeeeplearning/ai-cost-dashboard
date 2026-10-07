import { sql } from 'drizzle-orm'
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { projects, scenarioRevisions } from './projects'
import { users } from './identity'
import { businessServiceRevisions } from './enterprise-context'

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

/** 한 원천 mapping에는 현재 배분 head를 하나만 유지합니다. 과거 개정을 누적 합산하지 않습니다. */
export const serviceWorkloadBindings = pgTable(
  'service_workload_bindings',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    projectId: uuid('project_id').notNull(),
    projectWorkloadId: uuid('project_workload_id').notNull(),
    scenarioRevisionId: uuid('scenario_revision_id').notNull(),
    currentRevisionId: uuid('current_revision_id'),
    generation: integer('generation').notNull().default(0),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('ux_service_workload_binding_scope').on(t.organizationId, t.dataMode, t.id),
    uniqueIndex('ux_service_workload_binding_source').on(
      t.organizationId,
      t.dataMode,
      t.projectWorkloadId,
      t.scenarioRevisionId,
    ),
    foreignKey({
      name: 'fk_service_binding_mapping',
      columns: [
        t.organizationId,
        t.projectId,
        t.dataMode,
        t.projectWorkloadId,
        t.scenarioRevisionId,
      ],
      foreignColumns: [
        projectWorkloadMappings.organizationId,
        projectWorkloadMappings.projectId,
        projectWorkloadMappings.dataMode,
        projectWorkloadMappings.projectWorkloadId,
        projectWorkloadMappings.scenarioRevisionId,
      ],
    }).onDelete('restrict'),
    check(
      'ck_service_workload_binding_head',
      sql`(${t.currentRevisionId} is null) = (${t.generation} = 0)`,
    ),
    check('ck_service_workload_binding_generation', sql`${t.generation} >= 0`),
  ],
)

/** head의 순환 FK·동일 부모와 직전 번호 검사·추가 전용 trigger는 migration에 추가합니다. */
export const serviceWorkloadBindingRevisions = pgTable(
  'service_workload_binding_revisions',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    bindingId: uuid('binding_id').notNull(),
    revisionNo: integer('revision_no').notNull(),
    parentRevisionId: uuid('parent_revision_id'),
    schemaVersion: integer('schema_version').notNull(),
    payloadHash: text('payload_hash').notNull(),
    sourceQuantity: text('source_quantity').notNull(),
    unallocatedQuantity: text('unallocated_quantity').notNull(),
    unallocatedShare: text('unallocated_share').notNull(),
    splitPolicyRevisionId: uuid('split_policy_revision_id'),
    payload: jsonb('payload').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex('ux_workload_binding_revision_owner').on(
      t.organizationId,
      t.dataMode,
      t.bindingId,
      t.id,
    ),
    uniqueIndex('ux_workload_binding_revision_scope').on(t.organizationId, t.dataMode, t.id),
    uniqueIndex('ux_workload_binding_revision_no').on(t.organizationId, t.bindingId, t.revisionNo),
    index('ix_workload_binding_revision_owner').on(
      t.organizationId,
      t.bindingId,
      t.revisionNo.desc(),
    ),
    foreignKey({
      name: 'fk_workload_binding_revision_owner',
      columns: [t.organizationId, t.dataMode, t.bindingId],
      foreignColumns: [
        serviceWorkloadBindings.organizationId,
        serviceWorkloadBindings.dataMode,
        serviceWorkloadBindings.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_workload_binding_revision_parent',
      sql`(${t.revisionNo} = 1) = (${t.parentRevisionId} is null)`,
    ),
    check(
      'ck_workload_binding_revision_number',
      sql`${t.revisionNo} >= 1 and ${t.schemaVersion} = 1`,
    ),
    check('ck_workload_binding_revision_hash', sql`${t.payloadHash} ~ '^[a-f0-9]{64}$'`),
    check(
      'ck_workload_binding_revision_ids',
      sql`${t.id} <> ${t.bindingId} and ${t.id} is distinct from ${t.parentRevisionId}`,
    ),
    check(
      'ck_workload_binding_revision_quantities',
      sql`${t.sourceQuantity}::numeric >= 0 and ${t.unallocatedQuantity}::numeric >= 0 and ${t.unallocatedShare}::numeric between 0 and 1`,
    ),
    check('ck_workload_binding_revision_payload', sql`jsonb_typeof(${t.payload}) = 'object'`),
  ],
)

export const serviceWorkloadAllocations = pgTable(
  'service_workload_allocations',
  {
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    bindingRevisionId: uuid('binding_revision_id').notNull(),
    serviceId: uuid('service_id').notNull(),
    serviceRevisionId: uuid('service_revision_id').notNull(),
    quantity: text('quantity').notNull(),
    share: text('share').notNull(),
  },
  (t) => [
    primaryKey({
      name: 'pk_service_workload_allocation',
      columns: [t.bindingRevisionId, t.serviceId],
    }),
    foreignKey({
      name: 'fk_workload_allocation_binding',
      columns: [t.organizationId, t.dataMode, t.bindingRevisionId],
      foreignColumns: [
        serviceWorkloadBindingRevisions.organizationId,
        serviceWorkloadBindingRevisions.dataMode,
        serviceWorkloadBindingRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_workload_allocation_service',
      columns: [t.organizationId, t.serviceId, t.dataMode, t.serviceRevisionId],
      foreignColumns: [
        businessServiceRevisions.organizationId,
        businessServiceRevisions.serviceId,
        businessServiceRevisions.dataMode,
        businessServiceRevisions.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_workload_allocation_quantity',
      sql`${t.quantity}::numeric >= 0 and ${t.share}::numeric between 0 and 1`,
    ),
  ],
)
