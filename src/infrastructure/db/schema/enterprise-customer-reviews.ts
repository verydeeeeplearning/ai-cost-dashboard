import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  jsonb,
  timestamp,
  primaryKey,
  uniqueIndex,
  check,
} from 'drizzle-orm/pg-core'
import type { EnterpriseCustomerReview } from '@/domain/enterprise/customer-review'
import { organizations, users } from './identity'
export const enterpriseCustomerReviewCreations = pgTable(
  'enterprise_customer_review_creations',
  {
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    dataMode: text('data_mode').notNull(),
    id: uuid('id').notNull(),
    revisionId: uuid('revision_id').notNull(),
    actorUserId: uuid('actor_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    logicalCommandId: uuid('logical_command_id').notNull(),
    requestHash: text('request_hash').notNull(),
    payloadHash: text('payload_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    payload: jsonb('payload').$type<EnterpriseCustomerReview>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.dataMode, t.id] }),
    uniqueIndex('ux_customer_review_revision').on(t.organizationId, t.dataMode, t.revisionId),
    uniqueIndex('ux_customer_review_command').on(
      t.organizationId,
      t.dataMode,
      t.actorUserId,
      t.logicalCommandId,
    ),
    check('ck_customer_review_initial', sql`${t.dataMode}='customer' and ${t.id}<>${t.revisionId}`),
    check(
      'ck_customer_review_hash',
      sql`${t.requestHash} ~ '^[a-f0-9]{64}$' and ${t.payloadHash} ~ '^[a-f0-9]{64}$' and jsonb_typeof(${t.payload})='object'`,
    ),
  ],
)
