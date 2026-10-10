import { sql } from 'drizzle-orm'
import { pgTable, uuid, text, jsonb, foreignKey, check, index } from 'drizzle-orm/pg-core'
import { enterpriseWorkflowRevisions } from './enterprise-decision-workflow'
export const decisionWorkSignalRevisions = pgTable(
  'enterprise_work_signal_revisions',
  {
    workflowRevisionId: uuid('workflow_revision_id').primaryKey(),
    workItemId: uuid('work_item_id').notNull(),
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    payloadHash: text('payload_hash').notNull(),
    document: jsonb('document').notNull(),
  },
  (t) => [
    index('ix_work_signal_source').on(
      t.workItemId,
      sql`(${t.document}->'occurrence'->'lastSample'->'source'->>'revisionId')`,
    ),
    foreignKey({
      name: 'fk_work_signal_workflow',
      columns: [t.organizationId, t.dataMode, t.workItemId, t.workflowRevisionId],
      foreignColumns: [
        enterpriseWorkflowRevisions.organizationId,
        enterpriseWorkflowRevisions.dataMode,
        enterpriseWorkflowRevisions.entityId,
        enterpriseWorkflowRevisions.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_work_signal_document',
      sql`${t.dataMode} in ('demo','customer') and ${t.payloadHash} ~ '^[a-f0-9]{64}$' and jsonb_typeof(${t.document})='object'`,
    ),
  ],
)
