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
import type {
  EnterpriseReviewShare,
  EnterpriseReviewShareEvent,
} from '@/application/enterprise/ports/enterprise-review-share'
import { enterpriseReviewExportReceipts } from './enterprise-review-exports'
import { users } from './identity'
export const enterpriseReviewShares = pgTable(
  'enterprise_review_shares',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    exportId: uuid('export_id').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    logicalCommandId: uuid('logical_command_id').notNull(),
    commandHash: text('command_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    payload: jsonb('payload').$type<EnterpriseReviewShare>().notNull(),
    payloadHash: text('payload_hash').notNull(),
  },
  (t) => [
    uniqueIndex('ux_review_share_scope').on(t.organizationId, t.dataMode, t.id),
    uniqueIndex('ux_review_share_command').on(
      t.organizationId,
      t.dataMode,
      t.createdBy,
      t.logicalCommandId,
    ),
    foreignKey({
      name: 'fk_review_share_export',
      columns: [t.organizationId, t.dataMode, t.exportId],
      foreignColumns: [
        enterpriseReviewExportReceipts.organizationId,
        enterpriseReviewExportReceipts.dataMode,
        enterpriseReviewExportReceipts.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_review_share_hash',
      sql`${t.commandHash} ~ '^[a-f0-9]{64}$' and ${t.payloadHash} ~ '^[a-f0-9]{64}$'`,
    ),
  ],
)
export const enterpriseReviewShareEvents = pgTable(
  'enterprise_review_share_events',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    shareId: uuid('share_id').notNull(),
    actorUserId: uuid('actor_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    logicalCommandId: uuid('logical_command_id').notNull(),
    commandHash: text('command_hash').notNull(),
    action: text('action').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    payload: jsonb('payload').$type<EnterpriseReviewShareEvent>().notNull(),
    payloadHash: text('payload_hash').notNull(),
  },
  (t) => [
    uniqueIndex('ux_review_share_event_action').on(
      t.organizationId,
      t.dataMode,
      t.shareId,
      t.action,
    ),
    uniqueIndex('ux_review_share_event_command').on(
      t.organizationId,
      t.dataMode,
      t.actorUserId,
      t.logicalCommandId,
    ),
    foreignKey({
      name: 'fk_review_share_event_scope',
      columns: [t.organizationId, t.dataMode, t.shareId],
      foreignColumns: [
        enterpriseReviewShares.organizationId,
        enterpriseReviewShares.dataMode,
        enterpriseReviewShares.id,
      ],
    }).onDelete('restrict'),
    check('ck_review_share_event_action', sql`${t.action} in ('created','revoked')`),
    check(
      'ck_review_share_event_hash',
      sql`${t.commandHash} ~ '^[a-f0-9]{64}$' and ${t.payloadHash} ~ '^[a-f0-9]{64}$'`,
    ),
  ],
)
