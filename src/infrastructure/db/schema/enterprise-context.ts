import { sql } from 'drizzle-orm'
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { organizations, users } from './identity'

/** 개정 head의 순환 FK와 추가 전용 trigger는 대응 migration에서 관리한다. */
export const businessServices = pgTable(
  'business_services',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    dataMode: text('data_mode').notNull(),
    currentRevisionId: uuid('current_revision_id'),
    generation: integer('generation').notNull().default(0),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('ux_business_services_scope_id').on(table.organizationId, table.id, table.dataMode),
    index('ix_business_services_org_updated').on(
      table.organizationId,
      table.dataMode,
      table.updatedAt.desc(),
      table.id,
    ),
    check('ck_business_services_mode', sql`${table.dataMode} in ('demo','customer')`),
    check('ck_business_services_generation', sql`${table.generation} >= 0`),
    check(
      'ck_business_services_head',
      sql`(${table.currentRevisionId} is null) = (${table.generation} = 0)`,
    ),
  ],
)

export const businessServiceRevisions = pgTable(
  'business_service_revisions',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    serviceId: uuid('service_id').notNull(),
    dataMode: text('data_mode').notNull(),
    revisionNo: integer('revision_no').notNull(),
    parentRevisionId: uuid('parent_revision_id'),
    schemaVersion: integer('schema_version').notNull(),
    payloadHash: text('payload_hash').notNull(),
    name: text('name').notNull(),
    lifecycleState: text('lifecycle_state').notNull(),
    periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
    periodEnd: timestamp('period_end', { withTimezone: true }).notNull(),
    payload: jsonb('payload').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: 'fk_business_service_revision_owner',
      columns: [table.organizationId, table.serviceId, table.dataMode],
      foreignColumns: [
        businessServices.organizationId,
        businessServices.id,
        businessServices.dataMode,
      ],
    }).onDelete('restrict'),
    uniqueIndex('ux_business_service_revision_scope_id').on(
      table.organizationId,
      table.serviceId,
      table.dataMode,
      table.id,
    ),
    uniqueIndex('ux_business_service_revision_no').on(
      table.organizationId,
      table.serviceId,
      table.revisionNo,
    ),
    index('ix_business_service_revision_lifecycle').on(
      table.organizationId,
      table.dataMode,
      table.lifecycleState,
      table.createdAt.desc(),
      table.id,
    ),
    check('ck_business_service_revision_no', sql`${table.revisionNo} >= 1`),
    check(
      'ck_business_service_revision_parent',
      sql`(${table.revisionNo} = 1) = (${table.parentRevisionId} is null)`,
    ),
    check('ck_business_service_revision_version', sql`${table.schemaVersion} = 1`),
    check('ck_business_service_revision_hash', sql`${table.payloadHash} ~ '^[a-f0-9]{64}$'`),
    check(
      'ck_business_service_revision_distinct_id',
      sql`${table.id} <> ${table.serviceId} and ${table.id} is distinct from ${table.parentRevisionId}`,
    ),
    check(
      'ck_business_service_revision_name',
      sql`char_length(btrim(${table.name})) between 1 and 200`,
    ),
    check(
      'ck_business_service_revision_lifecycle',
      sql`${table.lifecycleState} in ('proposed','active','suspended','retired')`,
    ),
    check('ck_business_service_revision_period', sql`${table.periodStart} < ${table.periodEnd}`),
    check('ck_business_service_revision_payload', sql`jsonb_typeof(${table.payload}) = 'object'`),
  ],
)
