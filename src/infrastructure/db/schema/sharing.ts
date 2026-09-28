import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  timestamp,
  check,
  foreignKey,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core'
import { scenarioRevisions } from './projects'
import { users } from './identity'

export const publicLinks = pgTable(
  'public_links',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    revisionId: uuid('revision_id').notNull(),
    tokenHash: text('token_hash').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    revokedBy: uuid('revoked_by').references(() => users.id, { onDelete: 'restrict' }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (table) => [
    foreignKey({
      name: 'fk_public_links_org_revision',
      columns: [table.organizationId, table.revisionId],
      foreignColumns: [scenarioRevisions.organizationId, scenarioRevisions.id],
    }).onDelete('restrict'),
    uniqueIndex('ux_public_links_token_hash').on(table.tokenHash),
    index('ix_public_links_revision')
      .on(table.revisionId)
      .where(sql`${table.revokedAt} is null`),
    index('ix_public_links_org').on(table.organizationId, table.createdAt.desc()),
    check('ck_public_links_token_hash', sql`${table.tokenHash} ~ '^[0-9a-f]{64}$'`),
    check(
      'ck_public_links_revoked_pair',
      sql`(${table.revokedBy} is null) = (${table.revokedAt} is null)`,
    ),
  ],
)
