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
  type AnyPgColumn,
  type PgTableExtraConfigValue,
} from 'drizzle-orm/pg-core'
import { organizations, users } from './identity'
import { billingImports } from './billing'
import { businessServices, businessServiceRevisions } from './enterprise-context'
const scope = () => ({
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'restrict' }),
  dataMode: text('data_mode').notNull(),
})
const metadata = () => ({
  ...scope(),
  id: uuid('id').primaryKey(),
  entityId: uuid('entity_id').notNull(),
  revisionNo: integer('revision_no').notNull(),
  parentRevisionId: uuid('parent_revision_id'),
  schemaVersion: integer('schema_version').notNull(),
  payloadHash: text('payload_hash').notNull(),
  payload: jsonb('payload').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id, { onDelete: 'restrict' }),
})
export const enterpriseBillingAdmissions = pgTable(
  'enterprise_billing_admissions',
  { ...metadata(), importId: uuid('import_id').notNull() },
  (t): PgTableExtraConfigValue[] => [
    uniqueIndex('ux_billing_admission_scope').on(t.organizationId, t.dataMode, t.id),
    uniqueIndex('ux_billing_admission_import').on(t.organizationId, t.importId),
    foreignKey({
      name: 'fk_billing_admission_import',
      columns: [t.organizationId, t.importId],
      foreignColumns: [billingImports.organizationId, billingImports.id],
    }).onDelete('restrict'),
    check(
      'ck_billing_admission_demo',
      sql`${t.dataMode}='demo' and ${t.schemaVersion}=1 and ${t.revisionNo}=1 and ${t.parentRevisionId} is null and ${t.entityId}=${t.importId} and ${t.payloadHash} ~ '^[a-f0-9]{64}$'`,
    ),
  ],
)
export const enterpriseBillingMappings = pgTable(
  'enterprise_billing_mappings',
  {
    ...scope(),
    id: uuid('id').primaryKey(),
    serviceId: uuid('service_id').notNull(),
    currentRevisionId: uuid('current_revision_id'),
    generation: integer('generation').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
  },
  (t): PgTableExtraConfigValue[] => [
    uniqueIndex('ux_billing_mapping_scope').on(t.organizationId, t.dataMode, t.id),
    foreignKey({
      name: 'fk_billing_mapping_service',
      columns: [t.organizationId, t.dataMode, t.serviceId],
      foreignColumns: [
        businessServices.organizationId,
        businessServices.dataMode,
        businessServices.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_billing_mapping_head',
      columns: [t.organizationId, t.dataMode, t.id, t.currentRevisionId],
      foreignColumns: [
        enterpriseBillingMappingRevisions.organizationId,
        enterpriseBillingMappingRevisions.dataMode,
        enterpriseBillingMappingRevisions.entityId,
        enterpriseBillingMappingRevisions.id as AnyPgColumn,
      ],
    }).onDelete('restrict'),
    check(
      'ck_billing_mapping_demo',
      sql`${t.dataMode}='demo' and ${t.generation}>=0 and (${t.generation}=0)=(${t.currentRevisionId} is null) and ${t.updatedAt}>=${t.createdAt}`,
    ),
  ],
)
export const enterpriseBillingMappingRevisions = pgTable(
  'enterprise_billing_mapping_revisions',
  {
    ...metadata(),
    serviceId: uuid('service_id').notNull(),
    serviceRevisionId: uuid('service_revision_id').notNull(),
  },
  (t): PgTableExtraConfigValue[] => [
    uniqueIndex('ux_billing_mapping_revision_scope').on(t.organizationId, t.dataMode, t.id),
    uniqueIndex('ux_billing_mapping_revision_parent').on(
      t.organizationId,
      t.dataMode,
      t.entityId,
      t.id,
    ),
    uniqueIndex('ux_billing_mapping_revision_number').on(
      t.organizationId,
      t.dataMode,
      t.entityId,
      t.revisionNo,
    ),
    foreignKey({
      name: 'fk_billing_mapping_identity',
      columns: [t.organizationId, t.dataMode, t.entityId],
      foreignColumns: [
        enterpriseBillingMappings.organizationId,
        enterpriseBillingMappings.dataMode,
        enterpriseBillingMappings.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_billing_mapping_parent',
      columns: [t.organizationId, t.dataMode, t.entityId, t.parentRevisionId],
      foreignColumns: [t.organizationId, t.dataMode, t.entityId, t.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_billing_mapping_service_revision',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.serviceRevisionId],
      foreignColumns: [
        businessServiceRevisions.organizationId,
        businessServiceRevisions.dataMode,
        businessServiceRevisions.serviceId,
        businessServiceRevisions.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_billing_mapping_revision_demo',
      sql`${t.dataMode}='demo' and ${t.schemaVersion} in (1,2) and ${t.revisionNo}>=1 and (${t.revisionNo}=1)=(${t.parentRevisionId} is null) and ${t.payloadHash} ~ '^[a-f0-9]{64}$'`,
    ),
  ],
)
