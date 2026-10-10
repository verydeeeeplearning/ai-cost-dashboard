import { sql } from 'drizzle-orm'
import { check, foreignKey, index, pgTable, primaryKey, text, uuid } from 'drizzle-orm/pg-core'
import { decisionAlternativeRevisions, enterpriseDecisionEvaluations } from './enterprise-decisions'
import { tcaEvaluations } from './tca-evaluations'

export const enterpriseDecisionEvaluationTcaInputs = pgTable(
  'enterprise_decision_evaluation_tca_inputs',
  {
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    evaluationRunId: uuid('evaluation_run_id').notNull(),
    caseRevisionId: uuid('case_revision_id').notNull(),
    alternativeRevisionId: uuid('alternative_revision_id').notNull(),
    tcaRunId: uuid('tca_run_id').notNull(),
    tcaFingerprint: text('tca_fingerprint').notNull(),
  },
  (t) => [
    primaryKey({
      name: 'pk_decision_evaluation_tca_inputs',
      columns: [t.evaluationRunId, t.alternativeRevisionId, t.tcaRunId],
    }),
    foreignKey({
      name: 'fk_decision_tca_evaluation',
      columns: [t.organizationId, t.caseRevisionId, t.dataMode, t.evaluationRunId],
      foreignColumns: [
        enterpriseDecisionEvaluations.organizationId,
        enterpriseDecisionEvaluations.caseRevisionId,
        enterpriseDecisionEvaluations.dataMode,
        enterpriseDecisionEvaluations.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_decision_tca_alternative',
      columns: [t.organizationId, t.caseRevisionId, t.dataMode, t.alternativeRevisionId],
      foreignColumns: [
        decisionAlternativeRevisions.organizationId,
        decisionAlternativeRevisions.caseRevisionId,
        decisionAlternativeRevisions.dataMode,
        decisionAlternativeRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_decision_tca_run',
      columns: [t.organizationId, t.dataMode, t.tcaRunId],
      foreignColumns: [tcaEvaluations.organizationId, tcaEvaluations.dataMode, tcaEvaluations.id],
    }).onDelete('restrict'),
    index('ix_decision_tca_source').on(t.organizationId, t.dataMode, t.tcaRunId, t.evaluationRunId),
    check('ck_decision_tca_fingerprint', sql`${t.tcaFingerprint} ~ '^[a-f0-9]{64}$'`),
  ],
)
