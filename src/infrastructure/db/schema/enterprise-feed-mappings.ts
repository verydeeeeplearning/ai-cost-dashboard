import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  integer,
  jsonb,
  timestamp,
  uniqueIndex,
  index,
  foreignKey,
  check,
  type PgTableExtraConfigValue,
} from 'drizzle-orm/pg-core'
import { enterpriseFactCheckpoints } from './enterprise-decision-facts'
import { users } from './identity'
export const enterpriseFeedMappingRevisions = pgTable(
  'enterprise_feed_mapping_revisions',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    entityId: uuid('entity_id').notNull(),
    sourceId: text('source_id').notNull(),
    serviceKey: text('service_key').notNull(),
    revisionNo: integer('revision_no').notNull(),
    parentRevisionId: uuid('parent_revision_id'),
    payloadHash: text('payload_hash').notNull(),
    payload: jsonb('payload').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    commandId: uuid('command_id').notNull(),
    requestHash: text('request_hash').notNull(),
  },
  (t): PgTableExtraConfigValue[] => [
    uniqueIndex('ux_feed_mapping_scope').on(t.organizationId, t.dataMode, t.entityId, t.id),
    uniqueIndex('ux_feed_mapping_revision').on(
      t.organizationId,
      t.dataMode,
      t.sourceId,
      t.serviceKey,
      t.revisionNo,
    ),
    uniqueIndex('ux_feed_mapping_command').on(
      t.organizationId,
      t.dataMode,
      t.createdBy,
      t.commandId,
    ),
    index('ix_feed_mapping_head').on(
      t.organizationId,
      t.dataMode,
      t.sourceId,
      t.serviceKey,
      t.revisionNo.desc(),
    ),
    foreignKey({
      name: 'fk_feed_mapping_source',
      columns: [t.organizationId, t.dataMode, t.sourceId],
      foreignColumns: [
        enterpriseFactCheckpoints.organizationId,
        enterpriseFactCheckpoints.dataMode,
        enterpriseFactCheckpoints.sourceId,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_feed_mapping_parent',
      columns: [t.organizationId, t.dataMode, t.entityId, t.parentRevisionId],
      foreignColumns: [
        enterpriseFeedMappingRevisions.organizationId,
        enterpriseFeedMappingRevisions.dataMode,
        enterpriseFeedMappingRevisions.entityId,
        enterpriseFeedMappingRevisions.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_feed_mapping_revision',
      sql`${t.revisionNo}>0 and (${t.revisionNo}=1)=(${t.parentRevisionId} is null) and ${t.id}<>${t.entityId} and ${t.id} is distinct from ${t.parentRevisionId}`,
    ),
    check(
      'ck_feed_mapping_hash',
      sql`${t.payloadHash} ~ '^[a-f0-9]{64}$' and ${t.requestHash} ~ '^[a-f0-9]{64}$' and jsonb_typeof(${t.payload})='object'`,
    ),
    check('ck_feed_mapping_key', sql`length(${t.serviceKey}) between 1 and 512`),
  ],
)
