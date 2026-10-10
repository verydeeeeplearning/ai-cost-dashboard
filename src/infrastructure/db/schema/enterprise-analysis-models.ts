import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  jsonb,
  timestamp,
  uniqueIndex,
  foreignKey,
  check,
} from 'drizzle-orm/pg-core'
import { users } from './identity'
import { enterpriseDecisionEvaluations } from './enterprise-decisions'
export const enterpriseAnalysisModels = pgTable(
  'enterprise_analysis_models',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    caseRevisionId: uuid('case_revision_id').notNull(),
    evaluationRunId: uuid('evaluation_run_id').notNull(),
    sourceManifestHash: text('source_manifest_hash').notNull(),
    payloadHash: text('payload_hash').notNull(),
    document: jsonb('document').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex('ux_analysis_model_eval').on(t.organizationId, t.dataMode, t.evaluationRunId),
    uniqueIndex('ux_analysis_model_manifest').on(
      t.organizationId,
      t.dataMode,
      t.sourceManifestHash,
    ),
    foreignKey({
      name: 'fk_analysis_model_evaluation',
      columns: [t.organizationId, t.caseRevisionId, t.dataMode, t.evaluationRunId],
      foreignColumns: [
        enterpriseDecisionEvaluations.organizationId,
        enterpriseDecisionEvaluations.caseRevisionId,
        enterpriseDecisionEvaluations.dataMode,
        enterpriseDecisionEvaluations.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_analysis_model_hash',
      sql`${t.sourceManifestHash} ~ '^[a-f0-9]{64}$' and ${t.payloadHash} ~ '^[a-f0-9]{64}$' and ${t.dataMode} in ('demo','customer')`,
    ),
  ],
)
