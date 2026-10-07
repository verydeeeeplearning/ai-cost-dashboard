import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  integer,
  timestamp,
  jsonb,
  uniqueIndex,
  primaryKey,
  check,
  foreignKey,
  type PgTableExtraConfigValue,
} from 'drizzle-orm/pg-core'
import { users } from './identity'
import { scenarios, scenarioRevisions } from './projects'
import { projectWorkloadMappings } from './enterprise-workload-sources'
import { businessServiceRevisions } from './enterprise-context'
const sourceColumns = () => ({
  organizationId: uuid('organization_id').notNull(),
  dataMode: text('data_mode').notNull(),
  projectId: uuid('project_id').notNull(),
  projectWorkloadId: uuid('project_workload_id').notNull(),
  scenarioRevisionId: uuid('scenario_revision_id').notNull(),
})
const creatorColumns = () => ({
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id, { onDelete: 'no action' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
})
export const projectWorkloadRegistrationRevisions = pgTable(
  'project_workload_registration_revisions',
  {
    id: uuid('id').primaryKey(),
    ...sourceColumns(),
    scenarioId: uuid('scenario_id').notNull(),
    scenarioHeadRevisionId: uuid('scenario_head_revision_id').notNull(),
    sourceInputHash: text('source_input_hash').notNull(),
    payloadHash: text('payload_hash').notNull(),
    payload: jsonb('payload').notNull(),
    ...creatorColumns(),
  },
  (t) => [
    uniqueIndex('ux_workload_registration').on(
      t.organizationId,
      t.dataMode,
      t.projectWorkloadId,
      t.scenarioRevisionId,
    ),
    foreignKey({
      name: 'fk_workload_registration_source',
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
    }),
    foreignKey({
      name: 'fk_workload_registration_scenario',
      columns: [t.organizationId, t.scenarioId],
      foreignColumns: [scenarios.organizationId, scenarios.id],
    }),
    foreignKey({
      name: 'fk_workload_registration_head',
      columns: [t.scenarioId, t.scenarioHeadRevisionId],
      foreignColumns: [scenarioRevisions.scenarioId, scenarioRevisions.id],
    }),
    check('ck_workload_registration_mode', sql`${t.dataMode} in ('demo','customer')`),
    check(
      'ck_workload_registration_hash',
      sql`${t.sourceInputHash} ~ '^[a-f0-9]{64}$' and ${t.payloadHash} ~ '^[a-f0-9]{64}$'`,
    ),
    check(
      'ck_workload_registration_payload',
      sql`jsonb_typeof(${t.payload})='object' and ${t.payload}->>'quantityBasis'='declared_assumption' and ${t.payload}->>'syntheticDependency'='true'`,
    ),
  ],
)
export const workloadSplitPolicies = pgTable(
  'workload_split_policies',
  {
    id: uuid('id').primaryKey(),
    ...sourceColumns(),
    currentRevisionId: uuid('current_revision_id'),
    generation: integer('generation').notNull().default(0),
    ...creatorColumns(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (t): PgTableExtraConfigValue[] => [
    uniqueIndex('ux_workload_split_scope').on(t.organizationId, t.dataMode, t.id),
    uniqueIndex('ux_workload_split_owner').on(
      t.organizationId,
      t.dataMode,
      t.id,
      t.projectId,
      t.projectWorkloadId,
      t.scenarioRevisionId,
    ),
    foreignKey({
      name: 'fk_workload_split_source',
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
    }),
    foreignKey({
      name: 'fk_workload_split_head',
      columns: [t.organizationId, t.dataMode, t.id, t.currentRevisionId],
      foreignColumns: [
        workloadSplitPolicyRevisions.organizationId,
        workloadSplitPolicyRevisions.dataMode,
        workloadSplitPolicyRevisions.policyId,
        workloadSplitPolicyRevisions.id,
      ],
    }),
    check('ck_workload_split_head', sql`(${t.currentRevisionId} is null)=(${t.generation}=0)`),
    check(
      'ck_workload_split_generation',
      sql`${t.generation}>=0 and ${t.updatedAt}>=${t.createdAt}`,
    ),
    check('ck_workload_split_mode', sql`${t.dataMode} in ('demo','customer')`),
  ],
)
export const workloadSplitPolicyRevisions = pgTable(
  'workload_split_policy_revisions',
  {
    id: uuid('id').primaryKey(),
    ...sourceColumns(),
    policyId: uuid('policy_id').notNull(),
    revisionNo: integer('revision_no').notNull(),
    parentRevisionId: uuid('parent_revision_id'),
    schemaVersion: integer('schema_version').notNull(),
    payloadHash: text('payload_hash').notNull(),
    sourceQuantity: text('source_quantity').notNull(),
    unallocatedQuantity: text('unallocated_quantity').notNull(),
    unallocatedShare: text('unallocated_share').notNull(),
    payload: jsonb('payload').notNull(),
    ...creatorColumns(),
  },
  (t): PgTableExtraConfigValue[] => [
    uniqueIndex('ux_workload_split_revision_scope').on(t.organizationId, t.dataMode, t.id),
    uniqueIndex('ux_workload_split_revision_owner').on(
      t.organizationId,
      t.dataMode,
      t.policyId,
      t.id,
    ),
    uniqueIndex('ux_workload_split_revision_no').on(
      t.organizationId,
      t.dataMode,
      t.policyId,
      t.revisionNo,
    ),
    foreignKey({
      name: 'fk_workload_split_revision_owner',
      columns: [
        t.organizationId,
        t.dataMode,
        t.policyId,
        t.projectId,
        t.projectWorkloadId,
        t.scenarioRevisionId,
      ],
      foreignColumns: [
        workloadSplitPolicies.organizationId,
        workloadSplitPolicies.dataMode,
        workloadSplitPolicies.id,
        workloadSplitPolicies.projectId,
        workloadSplitPolicies.projectWorkloadId,
        workloadSplitPolicies.scenarioRevisionId,
      ],
    }),
    foreignKey({
      name: 'fk_workload_split_revision_parent',
      columns: [t.organizationId, t.dataMode, t.policyId, t.parentRevisionId],
      foreignColumns: [t.organizationId, t.dataMode, t.policyId, t.id],
    }),
    check(
      'ck_workload_split_revision_header',
      sql`${t.revisionNo}>=1 and ${t.schemaVersion}=1 and ${t.id}<>${t.policyId} and ${t.id} is distinct from ${t.parentRevisionId} and (${t.revisionNo}=1)=(${t.parentRevisionId} is null)`,
    ),
    check(
      'ck_workload_split_revision_payload',
      sql`jsonb_typeof(${t.payload})='object' and ${t.payload}->>'kind'='workload_split_policy'`,
    ),
    check('ck_workload_split_revision_hash', sql`${t.payloadHash} ~ '^[a-f0-9]{64}$'`),
    check(
      'ck_workload_split_revision_quantity',
      sql`${t.sourceQuantity} ~ '^[0-9]+([.][0-9]{1,12})?$' and ${t.unallocatedQuantity} ~ '^[0-9]+([.][0-9]{1,12})?$' and ${t.unallocatedShare} ~ '^[0-9]+([.][0-9]{1,12})?$' and ${t.unallocatedShare}::numeric between 0 and 1`,
    ),
  ],
)
export const workloadSplitAllocations = pgTable(
  'workload_split_allocations',
  {
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    policyRevisionId: uuid('policy_revision_id').notNull(),
    serviceId: uuid('service_id').notNull(),
    serviceRevisionId: uuid('service_revision_id').notNull(),
    quantity: text('quantity').notNull(),
    share: text('share').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.dataMode, t.policyRevisionId, t.serviceId] }),
    foreignKey({
      name: 'fk_workload_split_allocation_policy',
      columns: [t.organizationId, t.dataMode, t.policyRevisionId],
      foreignColumns: [
        workloadSplitPolicyRevisions.organizationId,
        workloadSplitPolicyRevisions.dataMode,
        workloadSplitPolicyRevisions.id,
      ],
    }),
    foreignKey({
      name: 'fk_workload_split_allocation_service',
      columns: [t.organizationId, t.serviceId, t.dataMode, t.serviceRevisionId],
      foreignColumns: [
        businessServiceRevisions.organizationId,
        businessServiceRevisions.serviceId,
        businessServiceRevisions.dataMode,
        businessServiceRevisions.id,
      ],
    }),
    check(
      'ck_workload_split_allocation_quantity',
      sql`${t.quantity} ~ '^[0-9]+([.][0-9]{1,12})?$' and ${t.share} ~ '^[0-9]+([.][0-9]{1,12})?$' and ${t.share}::numeric between 0 and 1`,
    ),
  ],
)
