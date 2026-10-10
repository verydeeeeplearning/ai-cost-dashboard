import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  jsonb,
  timestamp,
  foreignKey,
  check,
  uniqueIndex,
} from 'drizzle-orm/pg-core'
import { users } from './identity'
import {
  enterpriseWorkflowRecords,
  enterpriseWorkflowRevisions,
} from './enterprise-decision-workflow'
import type { DecisionAnalysisJobResult } from '@/application/enterprise/dtos/decision-analysis-jobs'

export const enterpriseAnalysisJobResults = pgTable(
  'enterprise_analysis_job_results',
  {
    jobId: uuid('job_id').primaryKey(),
    id: uuid('id').notNull(),
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    kind: text('kind').notNull().default('analysis_job'),
    completedRevisionId: uuid('completed_revision_id').notNull(),
    inputHash: text('input_hash').notNull(),
    payloadHash: text('payload_hash').notNull(),
    document: jsonb('document').$type<DecisionAnalysisJobResult>().notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex('ux_analysis_result_id').on(t.id),
    foreignKey({
      name: 'fk_analysis_result_owner',
      columns: [t.organizationId, t.dataMode, t.jobId, t.kind],
      foreignColumns: [
        enterpriseWorkflowRecords.organizationId,
        enterpriseWorkflowRecords.dataMode,
        enterpriseWorkflowRecords.id,
        enterpriseWorkflowRecords.kind,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_analysis_result_completion',
      columns: [t.organizationId, t.dataMode, t.jobId, t.completedRevisionId],
      foreignColumns: [
        enterpriseWorkflowRevisions.organizationId,
        enterpriseWorkflowRevisions.dataMode,
        enterpriseWorkflowRevisions.entityId,
        enterpriseWorkflowRevisions.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_analysis_result_kind',
      sql`${t.kind}='analysis_job' and ${t.dataMode} in ('demo','customer')`,
    ),
    check(
      'ck_analysis_result_hash',
      sql`${t.inputHash} ~ '^[a-f0-9]{64}$' and ${t.payloadHash} ~ '^[a-f0-9]{64}$'`,
    ),
  ],
)
