import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  integer,
  jsonb,
  timestamp,
  check,
  foreignKey,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core'
import { organizations, users } from './identity'
import { decisionCaseRevisions } from './enterprise-decisions'
import type { PaymentClassificationDocument } from '@/domain/enterprise/payment-classification'
export const paymentClassifications = pgTable(
  'enterprise_payment_classifications',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    dataMode: text('data_mode').notNull(),
    caseRevisionId: uuid('case_revision_id').notNull(),
    evaluationRunId: uuid('evaluation_run_id').notNull(),
    evaluationFingerprint: text('evaluation_fingerprint').notNull(),
    parentClassificationId: uuid('parent_classification_id'),
    schemaVersion: integer('schema_version').notNull(),
    payloadHash: text('payload_hash').notNull(),
    payload: jsonb('payload').$type<PaymentClassificationDocument>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
  },
  (t) => [
    uniqueIndex('ux_payment_classification_fixed_scope').on(
      t.organizationId,
      t.dataMode,
      t.caseRevisionId,
      t.evaluationRunId,
      t.evaluationFingerprint,
      t.id,
    ),
    index('ix_payment_classification_candidates').on(
      t.organizationId,
      t.dataMode,
      t.evaluationRunId,
      t.createdAt,
    ),
    foreignKey({
      name: 'fk_payment_classification_case',
      columns: [t.organizationId, t.caseRevisionId, t.dataMode],
      foreignColumns: [
        decisionCaseRevisions.organizationId,
        decisionCaseRevisions.id,
        decisionCaseRevisions.dataMode,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_payment_classification_parent',
      columns: [
        t.organizationId,
        t.dataMode,
        t.caseRevisionId,
        t.evaluationRunId,
        t.evaluationFingerprint,
        t.parentClassificationId,
      ],
      foreignColumns: [
        t.organizationId,
        t.dataMode,
        t.caseRevisionId,
        t.evaluationRunId,
        t.evaluationFingerprint,
        t.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_payment_classification_version',
      sql`${t.schemaVersion}=1 and ${t.payloadHash} ~ '^[a-f0-9]{64}$' and ${t.evaluationFingerprint} ~ '^[a-f0-9]{64}$' and ${t.dataMode} in ('demo','customer') and (${t.parentClassificationId} is null or ${t.parentClassificationId}<>${t.id})`,
    ),
  ],
)
