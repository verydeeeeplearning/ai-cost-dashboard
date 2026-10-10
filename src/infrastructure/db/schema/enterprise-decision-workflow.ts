import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  integer,
  timestamp,
  jsonb,
  check,
  foreignKey,
  index,
  uniqueIndex,
  type PgTableExtraConfigValue,
} from 'drizzle-orm/pg-core'
import type { DecisionWorkflowRevision } from '@/domain/enterprise/decision-workflow'
import { organizations, users } from './identity'
import {
  decisionCaseRevisions,
  enterpriseDecisionEvaluations,
  enterpriseDecisionRecords,
} from './enterprise-decisions'

export const enterpriseWorkflowRecords = pgTable(
  'enterprise_workflow_records',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    dataMode: text('data_mode').notNull(),
    kind: text('kind').notNull(),
    naturalKey: text('natural_key').notNull(),
    currentRevisionId: uuid('current_revision_id'),
    generation: integer('generation').notNull().default(0),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (t): PgTableExtraConfigValue[] => [
    uniqueIndex('ux_workflow_record_scope').on(t.organizationId, t.dataMode, t.id, t.kind),
    uniqueIndex('ux_workflow_natural_key').on(t.organizationId, t.dataMode, t.kind, t.naturalKey),
    index('ix_workflow_list').on(t.organizationId, t.dataMode, t.kind, t.updatedAt.desc(), t.id),
    check('ck_workflow_mode', sql`${t.dataMode} in ('demo','customer')`),
    check(
      'ck_workflow_kind',
      sql`${t.kind} in ('work_item','review_request','execution_plan','analysis_job')`,
    ),
    check(
      'ck_workflow_natural_key',
      sql`length(${t.naturalKey}) between 1 and 512 and ${t.naturalKey}=btrim(${t.naturalKey})`,
    ),
    check(
      'ck_workflow_head',
      sql`${t.generation}>=0 and (${t.currentRevisionId} is null)=(${t.generation}=0) and ${t.updatedAt}>=${t.createdAt}`,
    ),
    foreignKey({
      name: 'fk_workflow_head',
      columns: [t.organizationId, t.dataMode, t.id, t.currentRevisionId],
      foreignColumns: [
        enterpriseWorkflowRevisions.organizationId,
        enterpriseWorkflowRevisions.dataMode,
        enterpriseWorkflowRevisions.entityId,
        enterpriseWorkflowRevisions.id,
      ],
    }).onDelete('restrict'),
  ],
)

export const enterpriseWorkflowRevisions = pgTable(
  'enterprise_workflow_revisions',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    entityId: uuid('entity_id').notNull(),
    kind: text('kind').notNull(),
    state: text('state').notNull(),
    revisionNo: integer('revision_no').notNull(),
    parentRevisionId: uuid('parent_revision_id'),
    schemaVersion: integer('schema_version').notNull(),
    payloadHash: text('payload_hash').notNull(),
    payload: jsonb('payload').$type<DecisionWorkflowRevision>().notNull(),
    caseRevisionId: uuid('case_revision_id'),
    evaluationRunId: uuid('evaluation_run_id'),
    decisionRecordId: uuid('decision_record_id'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t): PgTableExtraConfigValue[] => [
    uniqueIndex('ux_workflow_revision_scope').on(t.organizationId, t.dataMode, t.entityId, t.id),
    uniqueIndex('ux_workflow_revision_number').on(
      t.organizationId,
      t.dataMode,
      t.entityId,
      t.revisionNo,
    ),
    index('ix_workflow_case').on(
      t.organizationId,
      t.dataMode,
      t.caseRevisionId,
      t.kind,
      t.createdAt.desc(),
    ),
    index('ix_workflow_evaluation').on(t.organizationId, t.dataMode, t.evaluationRunId),
    index('ix_workflow_decision').on(t.organizationId, t.dataMode, t.decisionRecordId),
    foreignKey({
      name: 'fk_workflow_revision_owner',
      columns: [t.organizationId, t.dataMode, t.entityId, t.kind],
      foreignColumns: [
        enterpriseWorkflowRecords.organizationId,
        enterpriseWorkflowRecords.dataMode,
        enterpriseWorkflowRecords.id,
        enterpriseWorkflowRecords.kind,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_workflow_parent',
      columns: [t.organizationId, t.dataMode, t.entityId, t.parentRevisionId],
      foreignColumns: [t.organizationId, t.dataMode, t.entityId, t.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_workflow_case',
      columns: [t.organizationId, t.caseRevisionId, t.dataMode],
      foreignColumns: [
        decisionCaseRevisions.organizationId,
        decisionCaseRevisions.id,
        decisionCaseRevisions.dataMode,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_workflow_evaluation',
      columns: [t.organizationId, t.caseRevisionId, t.dataMode, t.evaluationRunId],
      foreignColumns: [
        enterpriseDecisionEvaluations.organizationId,
        enterpriseDecisionEvaluations.caseRevisionId,
        enterpriseDecisionEvaluations.dataMode,
        enterpriseDecisionEvaluations.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_workflow_decision',
      columns: [t.organizationId, t.caseRevisionId, t.dataMode, t.decisionRecordId],
      foreignColumns: [
        enterpriseDecisionRecords.organizationId,
        enterpriseDecisionRecords.caseRevisionId,
        enterpriseDecisionRecords.dataMode,
        enterpriseDecisionRecords.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_workflow_revision',
      sql`(${t.schemaVersion}=1 or (${t.schemaVersion}=2 and ${t.kind}='analysis_job')) and ${t.revisionNo}>0 and (${t.parentRevisionId} is null)=(${t.revisionNo}=1) and ${t.id}<>${t.entityId} and ${t.id} is distinct from ${t.parentRevisionId}`,
    ),
    check(
      'ck_workflow_hash',
      sql`${t.payloadHash} ~ '^[a-f0-9]{64}$' and jsonb_typeof(${t.payload})='object'`,
    ),
    check(
      'ck_workflow_reference',
      sql`(${t.caseRevisionId} is not null or (${t.kind}='work_item' and ${t.evaluationRunId} is null and ${t.decisionRecordId} is null)) and (${t.decisionRecordId} is null or ${t.evaluationRunId} is not null) and (${t.kind}<>'review_request' or ${t.evaluationRunId} is not null) and (${t.kind}<>'execution_plan' or ${t.decisionRecordId} is not null)`,
    ),
    check(
      'ck_workflow_state',
      sql`(${t.kind}='work_item' and ${t.state} in ('open','in_progress','waiting','resolved','dismissed')) or (${t.kind}='review_request' and ${t.state} in ('draft','submitted','changes_requested','reviewed','rejected','withdrawn','superseded')) or (${t.kind}='execution_plan' and ${t.state} in ('planned','in_progress','applied','observing','completed','failed','cancelled','rolled_back')) or (${t.kind}='analysis_job' and ${t.state} in ('queued','running','completed','failed','cancelled'))`,
    ),
  ],
)
