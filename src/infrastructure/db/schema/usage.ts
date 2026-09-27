import { sql } from 'drizzle-orm'
import { bigint, check, integer, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core'
import { organizations } from './identity'

export const organizationUsage = pgTable(
  'organization_usage',
  {
    organizationId: uuid('organization_id')
      .primaryKey()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    revisionCount: integer('revision_count').notNull().default(0),
    storedBytes: bigint('stored_bytes', { mode: 'number' }).notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('ck_organization_usage_revision_count', sql`${table.revisionCount} >= 0`),
    check('ck_organization_usage_stored_bytes', sql`${table.storedBytes} >= 0`),
  ],
)
