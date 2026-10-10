import { sql } from 'drizzle-orm'
import { pgTable, uuid, text, jsonb, timestamp, foreignKey, check } from 'drizzle-orm/pg-core'
import { tcaLedgerRevisions } from './tca-ledger'
import { users } from './identity'
import type { DecisionServiceInputSnapshot } from '@/application/enterprise/ports/decision-service-input-snapshots'

export const enterpriseDecisionInputSnapshots = pgTable(
  'enterprise_decision_input_snapshots',
  {
    ledgerRevisionId: uuid('ledger_revision_id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    boundaryRevisionId: uuid('boundary_revision_id').notNull(),
    inputHash: text('input_hash').notNull(),
    sourceManifestHash: text('source_manifest_hash').notNull(),
    sourceFingerprint: text('source_fingerprint').notNull(),
    payloadHash: text('payload_hash').notNull(),
    document: jsonb('document').$type<DecisionServiceInputSnapshot>().notNull(),
    capturedAt: timestamp('captured_at', { withTimezone: true }).notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
  },
  (t) => [
    foreignKey({
      name: 'fk_decision_input_snapshot_ledger',
      columns: [t.organizationId, t.dataMode, t.ledgerRevisionId, t.boundaryRevisionId],
      foreignColumns: [
        tcaLedgerRevisions.organizationId,
        tcaLedgerRevisions.dataMode,
        tcaLedgerRevisions.id,
        tcaLedgerRevisions.boundaryRevisionId,
      ],
    }).onDelete('restrict'),
    check('ck_decision_input_snapshot_mode', sql`${t.dataMode} in ('demo','customer')`),
    check(
      'ck_decision_input_snapshot_hashes',
      sql`${t.inputHash} ~ '^[a-f0-9]{64}$' and ${t.sourceManifestHash} ~ '^[a-f0-9]{64}$' and ${t.sourceFingerprint} ~ '^[a-f0-9]{64}$' and ${t.payloadHash} ~ '^[a-f0-9]{64}$'`,
    ),
  ],
)
