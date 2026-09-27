import { sql } from 'drizzle-orm'
import {
  check,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

/** Clerk 계정의 확인된 프로필만 보관하며, 삭제 처리 뒤에는 식별 정보를 지운다. */
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey(),
    clerkUserId: text('clerk_user_id').notNull(),
    email: text('email'),
    displayName: text('display_name'),
    profileSyncedAt: timestamp('profile_synced_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('ux_users_clerk_user_id').on(table.clerkUserId),
    index('ix_users_email')
      .on(table.email)
      .where(sql`${table.deletedAt} is null`),
    check(
      'ck_users_display_name',
      sql`${table.displayName} is null or char_length(${table.displayName}) between 1 and 100`,
    ),
    check(
      'ck_users_deleted_profile',
      sql`${table.deletedAt} is null or (${table.email} is null and ${table.displayName} is null)`,
    ),
    check(
      'ck_users_email_lowercase',
      sql`${table.email} is null or ${table.email} = lower(${table.email})`,
    ),
  ],
)

export const organizations = pgTable(
  'organizations',
  {
    id: uuid('id').primaryKey(),
    name: text('name').notNull(),
    kind: text('kind').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('ck_organizations_name', sql`char_length(${table.name}) between 1 and 80`),
    check('ck_organizations_kind', sql`${table.kind} in ('personal', 'team')`),
  ],
)

export const memberships = pgTable(
  'memberships',
  {
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    roles: text('roles').array().notNull(),
    status: text('status').notNull(),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    removedAt: timestamp('removed_at', { withTimezone: true }),
  },
  (table) => [
    primaryKey({ name: 'pk_memberships_org_user', columns: [table.organizationId, table.userId] }),
    index('ix_memberships_user_active')
      .on(table.userId)
      .where(sql`${table.status} = 'active'`),
    check(
      'ck_memberships_roles',
      sql`cardinality(${table.roles}) between 1 and 4 and ${table.roles} <@ array['viewer','editor','budget_approver','admin']::text[]`,
    ),
    check('ck_memberships_status', sql`${table.status} in ('active', 'removed')`),
    check(
      'ck_memberships_removed_at',
      sql`(${table.status} = 'removed') = (${table.removedAt} is not null)`,
    ),
  ],
)

export const platformRoles = pgTable(
  'platform_roles',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    role: text('role').notNull(),
    source: text('source').notNull(),
    grantedBy: uuid('granted_by').references(() => users.id, { onDelete: 'restrict' }),
    grantedAt: timestamp('granted_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ name: 'pk_platform_roles_user_role', columns: [table.userId, table.role] }),
    check('ck_platform_roles_role', sql`${table.role} in ('price_publisher', 'platform_admin')`),
    check('ck_platform_roles_source', sql`${table.source} in ('environment', 'admin')`),
    check(
      'ck_platform_roles_granted_by',
      sql`(${table.source} = 'admin') = (${table.grantedBy} is not null)`,
    ),
  ],
)

export const invitations = pgTable(
  'invitations',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    email: text('email'),
    roles: text('roles').array().notNull(),
    status: text('status').notNull(),
    invitedBy: uuid('invited_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    respondedBy: uuid('responded_by').references(() => users.id, { onDelete: 'restrict' }),
    respondedAt: timestamp('responded_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('ux_invitations_pending')
      .on(table.organizationId, table.email)
      .where(sql`${table.status} = 'pending'`),
    index('ix_invitations_email_pending')
      .on(table.email)
      .where(sql`${table.status} = 'pending'`),
    check(
      'ck_invitations_roles',
      sql`cardinality(${table.roles}) between 1 and 4 and ${table.roles} <@ array['viewer','editor','budget_approver','admin']::text[]`,
    ),
    check(
      'ck_invitations_status',
      sql`${table.status} in ('pending','accepted','declined','revoked')`,
    ),
    check(
      'ck_invitations_pending_email',
      sql`${table.status} <> 'pending' or ${table.email} is not null`,
    ),
    check(
      'ck_invitations_email_lowercase',
      sql`${table.email} is null or ${table.email} = lower(${table.email})`,
    ),
    check(
      'ck_invitations_responded_at',
      sql`(${table.respondedBy} is null) = (${table.respondedAt} is null)`,
    ),
  ],
)

export const webhookEvents = pgTable('webhook_events', {
  svixId: text('svix_id').primaryKey(),
  eventType: text('event_type').notNull(),
  receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
})
