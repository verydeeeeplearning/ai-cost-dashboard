import { sql } from 'drizzle-orm'
import { check, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { organizations, users } from './identity'

export const enterpriseOrganizationalUnitReferences = pgTable(
  'enterprise_organizational_unit_references',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    dataMode: text('data_mode').notNull(),
    referenceKey: text('reference_key').notNull(),
    name: text('name').notNull(),
    referenceVersion: text('reference_version').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex('ux_enterprise_org_unit_scope_id').on(
      table.organizationId,
      table.dataMode,
      table.id,
    ),
    uniqueIndex('ux_enterprise_org_unit_reference').on(
      table.organizationId,
      table.dataMode,
      table.referenceVersion,
      table.referenceKey,
    ),
    check('ck_enterprise_org_unit_mode', sql`${table.dataMode} in ('demo','customer')`),
    check('ck_enterprise_org_unit_key', sql`${table.referenceKey} ~ '^[a-z][a-z0-9_-]{0,79}$'`),
    check('ck_enterprise_org_unit_name', sql`char_length(btrim(${table.name})) between 1 and 100`),
    check(
      'ck_enterprise_org_unit_version',
      sql`${table.referenceVersion} ~ '^[a-zA-Z0-9][a-zA-Z0-9/_.:-]{0,159}$'`,
    ),
  ],
)
