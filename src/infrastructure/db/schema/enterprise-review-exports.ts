import { sql } from 'drizzle-orm'
import {
  check,
  foreignKey,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import type { EnterpriseReviewExportReceipt } from '@/application/enterprise/ports/enterprise-review-export'
import { organizations, users } from './identity'
import { enterprisePortfolioEvaluations } from './enterprise-investments'
import { enterpriseDecisionEvaluations } from './enterprise-decisions'
import { tcaEvaluations } from './tca-evaluations'
import { observationRevisions } from './enterprise-observations'

export const enterpriseReviewExportReceipts = pgTable(
  'enterprise_review_export_receipts',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    dataMode: text('data_mode').notNull(),
    actorUserId: uuid('actor_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    logicalCommandId: uuid('logical_command_id').notNull(),
    commandHash: text('command_hash').notNull(),
    reportKind: text('report_kind').notNull(),
    portfolioEvaluationId: uuid('portfolio_evaluation_id'),
    decisionEvaluationId: uuid('decision_evaluation_id'),
    tcaEvaluationId: uuid('tca_evaluation_id'),
    economicRevisionId: uuid('economic_revision_id'),
    economicServiceId: uuid('economic_service_id'),
    fixedFingerprint: text('fixed_fingerprint').notNull(),
    projectionHash: text('projection_hash').notNull(),
    contentHash: text('content_hash').notNull(),
    artifactFormat: text('artifact_format').notNull(),
    projection: text('projection').notNull(),
    payload: jsonb('payload').$type<EnterpriseReviewExportReceipt>().notNull(),
    payloadHash: text('payload_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex('ux_review_export_scope').on(t.organizationId, t.dataMode, t.id),
    uniqueIndex('ux_review_export_command').on(
      t.organizationId,
      t.dataMode,
      t.actorUserId,
      t.logicalCommandId,
    ),
    foreignKey({
      name: 'fk_review_export_portfolio',
      columns: [t.organizationId, t.dataMode, t.portfolioEvaluationId],
      foreignColumns: [
        enterprisePortfolioEvaluations.organizationId,
        enterprisePortfolioEvaluations.dataMode,
        enterprisePortfolioEvaluations.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_review_export_decision',
      columns: [t.organizationId, t.dataMode, t.decisionEvaluationId],
      foreignColumns: [
        enterpriseDecisionEvaluations.organizationId,
        enterpriseDecisionEvaluations.dataMode,
        enterpriseDecisionEvaluations.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_review_export_tca',
      columns: [t.organizationId, t.dataMode, t.tcaEvaluationId],
      foreignColumns: [tcaEvaluations.organizationId, tcaEvaluations.dataMode, tcaEvaluations.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_review_export_economic',
      columns: [t.organizationId, t.dataMode, t.economicServiceId, t.economicRevisionId],
      foreignColumns: [
        observationRevisions.organizationId,
        observationRevisions.dataMode,
        observationRevisions.serviceId,
        observationRevisions.id,
      ],
    }).onDelete('restrict'),
    check('ck_review_export_scope', sql`${t.dataMode} in ('demo','customer')`),
    check(
      'ck_review_export_economic_service',
      sql`(${t.economicRevisionId} is null)=(${t.economicServiceId} is null)`,
    ),
    check(
      'ck_review_export_kind',
      sql`${t.reportKind} in ('portfolio','decision','tca','economic') and num_nonnulls(${t.portfolioEvaluationId},${t.decisionEvaluationId},${t.tcaEvaluationId},${t.economicRevisionId})=1 and (${t.reportKind}='portfolio')=(${t.portfolioEvaluationId} is not null) and (${t.reportKind}='decision')=(${t.decisionEvaluationId} is not null) and (${t.reportKind}='tca')=(${t.tcaEvaluationId} is not null) and (${t.reportKind}='economic')=(${t.economicRevisionId} is not null)`,
    ),
    check(
      'ck_review_export_policy',
      sql`${t.artifactFormat} in ('csv','pdf') and ${t.projection} in ('full','restricted')`,
    ),
    check(
      'ck_review_export_hashes',
      sql`${t.commandHash} ~ '^[a-f0-9]{64}$' and ${t.fixedFingerprint} ~ '^[a-f0-9]{64}$' and ${t.projectionHash} ~ '^[a-f0-9]{64}$' and ${t.contentHash} ~ '^[a-f0-9]{64}$' and ${t.payloadHash} ~ '^[a-f0-9]{64}$'`,
    ),
  ],
)
export const enterpriseReviewExportArtifacts = pgTable(
  'enterprise_review_export_artifacts',
  {
    receiptId: uuid('receipt_id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    mimeType: text('mime_type').notNull(),
    artifactBase64: text('artifact_base64').notNull(),
    byteLength: integer('byte_length').notNull(),
    contentHash: text('content_hash').notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_review_export_artifact',
      columns: [t.organizationId, t.dataMode, t.receiptId],
      foreignColumns: [
        enterpriseReviewExportReceipts.organizationId,
        enterpriseReviewExportReceipts.dataMode,
        enterpriseReviewExportReceipts.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_review_export_artifact_bytes',
      sql`${t.byteLength}>0 and ${t.byteLength}<=10485760 and octet_length(decode(${t.artifactBase64},'base64'))=${t.byteLength} and ${t.contentHash} ~ '^[a-f0-9]{64}$'`,
    ),
    check(
      'ck_review_export_artifact_mime',
      sql`${t.mimeType} in ('application/pdf','text/csv'||chr(59)||' charset=utf-8')`,
    ),
  ],
)
