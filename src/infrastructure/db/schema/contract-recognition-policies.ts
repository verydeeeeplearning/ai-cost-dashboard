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
} from 'drizzle-orm/pg-core'
import { organizations, users } from './identity'
import { enterpriseCommercialContractRevisions } from './enterprise-investments'
import type { ContractTransitionRecognitionRevision } from '@/domain/enterprise/contract-transition-timeline'

export const enterpriseContractRecognitionPolicyRevisions = pgTable(
  'enterprise_contract_recognition_policy_revisions',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    dataMode: text('data_mode').notNull(),
    entityId: uuid('entity_id').notNull(),
    revisionNo: integer('revision_no').notNull(),
    parentRevisionId: uuid('parent_revision_id'),
    schemaVersion: integer('schema_version').notNull(),
    payloadHash: text('payload_hash').notNull(),
    payload: jsonb('payload').$type<ContractTransitionRecognitionRevision>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    contractEntityId: uuid('contract_entity_id').notNull(),
    contractRevisionId: uuid('contract_revision_id').notNull(),
  },
  (t) => [
    uniqueIndex('ux_contract_recognition_scope').on(t.organizationId, t.dataMode, t.id),
    uniqueIndex('ux_contract_recognition_owner').on(t.organizationId, t.dataMode, t.entityId, t.id),
    uniqueIndex('ux_contract_recognition_number').on(t.entityId, t.revisionNo),
    uniqueIndex('ux_contract_recognition_target').on(
      t.organizationId,
      t.dataMode,
      t.contractRevisionId,
    ),
    foreignKey({
      name: 'fk_contract_recognition_target',
      columns: [t.organizationId, t.dataMode, t.contractEntityId, t.contractRevisionId],
      foreignColumns: [
        enterpriseCommercialContractRevisions.organizationId,
        enterpriseCommercialContractRevisions.dataMode,
        enterpriseCommercialContractRevisions.entityId,
        enterpriseCommercialContractRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_contract_recognition_parent',
      columns: [t.organizationId, t.dataMode, t.entityId, t.parentRevisionId],
      foreignColumns: [t.organizationId, t.dataMode, t.entityId, t.id],
    }).onDelete('restrict'),
    check(
      'ck_contract_recognition_version',
      sql`${t.schemaVersion}=1 and ${t.revisionNo}>0 and ${t.payloadHash} ~ '^[a-f0-9]{64}$' and ${t.dataMode} in ('demo','customer') and ((${t.revisionNo}=1 and ${t.parentRevisionId} is null) or (${t.revisionNo}>1 and ${t.parentRevisionId} is not null))`,
    ),
  ],
)
