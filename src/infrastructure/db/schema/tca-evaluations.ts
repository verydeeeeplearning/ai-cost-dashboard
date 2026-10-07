import { sql } from 'drizzle-orm'
import {
  check,
  foreignKey,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import type { ResultDocument3 } from '@/application/tca/documents'
import { organizations, users } from './identity'
import { tcaBoundaryRevisions, tcaLedgerRevisions } from './tca-ledger'
import { outcomeDefinitionRevisions } from './enterprise-measurements'

export const tcaEvaluations = pgTable(
  'tca_evaluations',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    dataMode: text('data_mode').notNull(),
    boundaryRevisionId: uuid('boundary_revision_id').notNull(),
    ledgerRevisionId: uuid('ledger_revision_id').notNull(),
    definitionRevisionId: uuid('definition_revision_id'),
    definitionServiceId: uuid('definition_service_id'),
    engineVersion: text('engine_version').notNull(),
    policyVersion: text('policy_version').notNull(),
    inputHash: text('input_hash').notNull(),
    resultHash: text('result_hash').notNull(),
    fingerprint: text('fingerprint').notNull(),
    document: jsonb('document').$type<ResultDocument3>().notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex('ux_tca_evaluation_scope').on(t.organizationId, t.dataMode, t.id),
    uniqueIndex('ux_tca_evaluation_input').on(
      t.organizationId,
      t.dataMode,
      t.engineVersion,
      t.policyVersion,
      t.inputHash,
    ),
    foreignKey({
      name: 'fk_tca_evaluation_boundary',
      columns: [t.organizationId, t.dataMode, t.boundaryRevisionId],
      foreignColumns: [
        tcaBoundaryRevisions.organizationId,
        tcaBoundaryRevisions.dataMode,
        tcaBoundaryRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_tca_evaluation_ledger',
      columns: [t.organizationId, t.dataMode, t.ledgerRevisionId, t.boundaryRevisionId],
      foreignColumns: [
        tcaLedgerRevisions.organizationId,
        tcaLedgerRevisions.dataMode,
        tcaLedgerRevisions.id,
        tcaLedgerRevisions.boundaryRevisionId,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_tca_evaluation_definition',
      columns: [t.organizationId, t.dataMode, t.definitionServiceId, t.definitionRevisionId],
      foreignColumns: [
        outcomeDefinitionRevisions.organizationId,
        outcomeDefinitionRevisions.dataMode,
        outcomeDefinitionRevisions.serviceId,
        outcomeDefinitionRevisions.id,
      ],
    }).onDelete('restrict'),
    check('ck_tca_evaluation_mode', sql`${t.dataMode} in ('demo','customer')`),
    check(
      'ck_tca_evaluation_definition',
      sql`(${t.definitionRevisionId} is null)=(${t.definitionServiceId} is null)`,
    ),
    check(
      'ck_tca_evaluation_versions',
      sql`${t.engineVersion}='tca-1.0.0' and ${t.policyVersion}='tca-recognition/1' and ${t.document}->>'format'='ai-cost-dashboard/result' and (${t.document}->>'version')::integer=3`,
    ),
    check(
      'ck_tca_evaluation_hashes',
      sql`${t.inputHash} ~ '^[a-f0-9]{64}$' and ${t.resultHash} ~ '^[a-f0-9]{64}$' and ${t.fingerprint} ~ '^[a-f0-9]{64}$'`,
    ),
  ],
)
