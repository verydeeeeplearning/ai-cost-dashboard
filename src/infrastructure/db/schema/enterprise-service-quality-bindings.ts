import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  jsonb,
  timestamp,
  integer,
  uniqueIndex,
  foreignKey,
  check,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core'
import { users } from './identity'
import { businessServiceRevisions } from './enterprise-context'
import { outcomeDefinitionRevisions, workloadRequirementRevisions } from './enterprise-measurements'
export const enterpriseServiceQualityBindings = pgTable(
  'enterprise_service_quality_bindings',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    serviceId: uuid('service_id').notNull(),
    serviceRevisionId: uuid('service_revision_id').notNull(),
    definitionRevisionId: uuid('definition_revision_id').notNull(),
    requirementRevisionId: uuid('requirement_revision_id').notNull(),
    definitionKey: text('definition_key').notNull(),
    payloadHash: text('payload_hash').notNull(),
    document: jsonb('document').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex('ux_quality_binding_scope').on(t.organizationId, t.dataMode, t.id),
    uniqueIndex('ux_quality_binding_pair').on(
      t.organizationId,
      t.dataMode,
      t.serviceRevisionId,
      t.definitionRevisionId,
      t.requirementRevisionId,
      t.definitionKey,
    ),
    foreignKey({
      name: 'fk_quality_binding_service',
      columns: [t.organizationId, t.serviceId, t.dataMode, t.serviceRevisionId],
      foreignColumns: [
        businessServiceRevisions.organizationId,
        businessServiceRevisions.serviceId,
        businessServiceRevisions.dataMode,
        businessServiceRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_quality_binding_definition',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.definitionRevisionId],
      foreignColumns: [
        outcomeDefinitionRevisions.organizationId,
        outcomeDefinitionRevisions.dataMode,
        outcomeDefinitionRevisions.serviceId,
        outcomeDefinitionRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_quality_binding_requirement',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.requirementRevisionId],
      foreignColumns: [
        workloadRequirementRevisions.organizationId,
        workloadRequirementRevisions.dataMode,
        workloadRequirementRevisions.serviceId,
        workloadRequirementRevisions.id,
      ],
    }).onDelete('restrict'),
    check('ck_quality_binding_mode', sql`${t.dataMode} in ('demo','customer')`),
    check('ck_quality_binding_hash', sql`${t.payloadHash} ~ '^[a-f0-9]{64}$'`),
    check('ck_quality_binding_key', sql`char_length(btrim(${t.definitionKey})) between 1 and 200`),
  ],
)
export const enterpriseServiceQualityBindingStates = pgTable(
  'enterprise_service_quality_binding_states',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    bindingRevisionId: uuid('binding_revision_id').notNull(),
    revisionNo: integer('revision_no').notNull(),
    parentRevisionId: uuid('parent_revision_id'),
    state: text('state').notNull(),
    payloadHash: text('payload_hash').notNull(),
    document: jsonb('document').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex('ux_quality_binding_state_no').on(
      t.organizationId,
      t.dataMode,
      t.bindingRevisionId,
      t.revisionNo,
    ),
    uniqueIndex('ux_quality_binding_state_scope').on(
      t.organizationId,
      t.dataMode,
      t.bindingRevisionId,
      t.id,
    ),
    foreignKey({
      name: 'fk_quality_binding_state_policy',
      columns: [t.organizationId, t.dataMode, t.bindingRevisionId],
      foreignColumns: [
        enterpriseServiceQualityBindings.organizationId,
        enterpriseServiceQualityBindings.dataMode,
        enterpriseServiceQualityBindings.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_quality_binding_state_parent',
      columns: [t.organizationId, t.dataMode, t.bindingRevisionId, t.parentRevisionId],
      foreignColumns: [
        t.organizationId as AnyPgColumn,
        t.dataMode as AnyPgColumn,
        t.bindingRevisionId as AnyPgColumn,
        t.id as AnyPgColumn,
      ],
    }).onDelete('restrict'),
    check(
      'ck_quality_binding_state',
      sql`${t.id}<>${t.bindingRevisionId} and ((${t.revisionNo}=1 and ${t.state}='active' and ${t.parentRevisionId} is null) or (${t.revisionNo}=2 and ${t.state}='withdrawn' and ${t.parentRevisionId} is not null and ${t.id}<>${t.parentRevisionId}))`,
    ),
    check('ck_quality_binding_state_hash', sql`${t.payloadHash} ~ '^[a-f0-9]{64}$'`),
  ],
)
