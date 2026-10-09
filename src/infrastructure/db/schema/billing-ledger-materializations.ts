import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  integer,
  jsonb,
  timestamp,
  uniqueIndex,
  foreignKey,
  check,
} from 'drizzle-orm/pg-core'
import { organizations, users } from './identity'
import { tcaLedgerRevisions, tcaBoundaryRevisions } from './tca-ledger'
import { enterpriseBillingMappingRevisions } from './enterprise-billing-scope-mappings'
export const billingLedgerMaterializations = pgTable(
  'billing_ledger_materializations',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    dataMode: text('data_mode').notNull(),
    ledgerId: uuid('ledger_id').notNull(),
    ledgerRevisionId: uuid('ledger_revision_id').notNull(),
    boundaryRevisionId: uuid('boundary_revision_id').notNull(),
    mappingRevisionId: uuid('mapping_revision_id').notNull(),
    generation: integer('generation').notNull(),
    bindingHash: text('binding_hash').notNull(),
    payloadHash: text('payload_hash').notNull(),
    payload: jsonb('payload').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
  },
  (t) => [
    uniqueIndex('ux_billing_ledger_materialization_scope').on(t.organizationId, t.dataMode, t.id),
    uniqueIndex('ux_billing_ledger_materialization_revision').on(
      t.organizationId,
      t.dataMode,
      t.ledgerRevisionId,
    ),
    foreignKey({
      name: 'fk_billing_ledger_materialization_ledger',
      columns: [t.organizationId, t.dataMode, t.ledgerRevisionId, t.boundaryRevisionId],
      foreignColumns: [
        tcaLedgerRevisions.organizationId,
        tcaLedgerRevisions.dataMode,
        tcaLedgerRevisions.id,
        tcaLedgerRevisions.boundaryRevisionId,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_billing_ledger_materialization_boundary',
      columns: [t.organizationId, t.dataMode, t.boundaryRevisionId],
      foreignColumns: [
        tcaBoundaryRevisions.organizationId,
        tcaBoundaryRevisions.dataMode,
        tcaBoundaryRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_billing_ledger_materialization_mapping',
      columns: [t.organizationId, t.dataMode, t.mappingRevisionId],
      foreignColumns: [
        enterpriseBillingMappingRevisions.organizationId,
        enterpriseBillingMappingRevisions.dataMode,
        enterpriseBillingMappingRevisions.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_billing_ledger_materialization_demo',
      sql`${t.dataMode}='demo' and ${t.generation}>0 and ${t.bindingHash} ~ '^[a-f0-9]{64}$' and ${t.payloadHash} ~ '^[a-f0-9]{64}$'`,
    ),
  ],
)
