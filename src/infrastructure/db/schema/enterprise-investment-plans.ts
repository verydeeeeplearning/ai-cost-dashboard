import { sql } from 'drizzle-orm'
import {
  check,
  foreignKey,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type PgColumnBuilderBase,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core'
import { organizations, users } from './identity'
import { enterpriseCommercialContractRevisions } from './enterprise-investments'
import type {
  CapitalPlanRevision,
  ContractConsumptionRevision,
} from '@/domain/enterprise/investment-plan-revisions'
const scope = () => ({
  organizationId: uuid('organization_id').notNull(),
  dataMode: text('data_mode').notNull(),
})
function identity<T extends Record<string, PgColumnBuilderBase>>(name: string, fields: T) {
  return pgTable(
    name,
    {
      id: uuid('id').primaryKey(),
      ...scope(),
      currentRevisionId: uuid('current_revision_id'),
      generation: integer('generation').notNull().default(0),
      createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
      updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
      createdBy: uuid('created_by')
        .notNull()
        .references(() => users.id, { onDelete: 'restrict' }),
      archivedAt: timestamp('archived_at', { withTimezone: true }),
      ...fields,
    },
    (t) => {
      const constraints = [
        uniqueIndex(`ux_${name}_scope`).on(t.organizationId, t.dataMode, t.id),
        foreignKey({
          name: `${name}_org_fk`,
          columns: [t.organizationId],
          foreignColumns: [organizations.id],
        }).onDelete('restrict'),
        check(`ck_${name}_mode`, sql`${t.dataMode} in ('demo','customer')`),
        check(
          `ck_${name}_head`,
          sql`${t.generation}>=0 and (${t.currentRevisionId} is null)=(${t.generation}=0) and ${t.updatedAt}>=${t.createdAt}`,
        ),
      ]
      const contractColumn = (t as unknown as { contractRevisionId?: AnyPgColumn })
        .contractRevisionId
      if (contractColumn)
        constraints.push(
          uniqueIndex(`ux_${name}_scope_contract`).on(
            t.organizationId,
            t.dataMode,
            t.id,
            contractColumn,
          ),
          foreignKey({
            name: `${name}_contract_scope_fk`,
            columns: [t.organizationId, t.dataMode, contractColumn],
            foreignColumns: [
              enterpriseCommercialContractRevisions.organizationId,
              enterpriseCommercialContractRevisions.dataMode,
              enterpriseCommercialContractRevisions.id,
            ],
          }).onDelete('restrict'),
        )
      return constraints
    },
  )
}
function revision<T extends Record<string, PgColumnBuilderBase>>(
  name: string,
  owner: ReturnType<typeof identity>,
  fields: T,
) {
  return pgTable(
    name,
    {
      id: uuid('id').primaryKey(),
      ...scope(),
      entityId: uuid('entity_id').notNull(),
      revisionNo: integer('revision_no').notNull(),
      parentRevisionId: uuid('parent_revision_id'),
      schemaVersion: integer('schema_version').notNull(),
      payloadHash: text('payload_hash').notNull(),
      createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
      createdBy: uuid('created_by')
        .notNull()
        .references(() => users.id, { onDelete: 'restrict' }),
      ...fields,
    },
    (t) => {
      const constraints = [
        uniqueIndex(`ux_${name}_scope`).on(t.organizationId, t.dataMode, t.id),
        uniqueIndex(`ux_${name}_owner_id`).on(t.organizationId, t.dataMode, t.entityId, t.id),
        uniqueIndex(`ux_${name}_number`).on(t.entityId, t.revisionNo),
        foreignKey({
          name: `${name}_owner_fk`,
          columns: [t.organizationId, t.dataMode, t.entityId],
          foreignColumns: [owner.organizationId, owner.dataMode, owner.id],
        }).onDelete('restrict'),
        foreignKey({
          name: `${name}_parent_fk`,
          columns: [t.organizationId, t.dataMode, t.entityId, t.parentRevisionId],
          foreignColumns: [t.organizationId, t.dataMode, t.entityId, t.id],
        }).onDelete('restrict'),
        check(
          `ck_${name}_meta`,
          sql`${t.schemaVersion}=1 and ${t.revisionNo}>0 and ${t.id}<>${t.entityId} and ${t.payloadHash} ~ '^[a-f0-9]{64}$' and (${t.parentRevisionId} is null)=(${t.revisionNo}=1) and (${t.parentRevisionId} is null or ${t.parentRevisionId}<>${t.id})`,
        ),
      ]
      const contractColumn = (t as unknown as { contractRevisionId?: AnyPgColumn })
        .contractRevisionId
      const ownerContract = (owner as unknown as { contractRevisionId?: AnyPgColumn })
        .contractRevisionId
      if (contractColumn && ownerContract)
        constraints.push(
          foreignKey({
            name: `${name}_owner_contract_fk`,
            columns: [t.organizationId, t.dataMode, t.entityId, contractColumn],
            foreignColumns: [owner.organizationId, owner.dataMode, owner.id, ownerContract],
          }).onDelete('restrict'),
          foreignKey({
            name: `${name}_contract_scope_fk`,
            columns: [t.organizationId, t.dataMode, contractColumn],
            foreignColumns: [
              enterpriseCommercialContractRevisions.organizationId,
              enterpriseCommercialContractRevisions.dataMode,
              enterpriseCommercialContractRevisions.id,
            ],
          }).onDelete('restrict'),
        )
      return constraints
    },
  )
}

export const enterpriseCapitalPlans = identity('enterprise_capital_plans', {})
export const enterpriseContractConsumptions = identity('enterprise_contract_consumptions', {
  contractRevisionId: uuid('contract_revision_id')
    .notNull()
    .references(() => enterpriseCommercialContractRevisions.id),
})
export const enterpriseCapitalPlanRevisions = revision(
  'enterprise_capital_plan_revisions',
  enterpriseCapitalPlans,
  { payload: jsonb('payload').$type<CapitalPlanRevision>().notNull() },
)
export const enterpriseContractConsumptionRevisions = revision(
  'enterprise_contract_consumption_revisions',
  enterpriseContractConsumptions,
  {
    contractRevisionId: uuid('contract_revision_id')
      .notNull()
      .references(() => enterpriseCommercialContractRevisions.id),
    payload: jsonb('payload').$type<ContractConsumptionRevision>().notNull(),
  },
)
export const enterpriseContractConsumptionEventClaims = pgTable(
  'enterprise_contract_consumption_event_claims',
  {
    ...scope(),
    contractRevisionId: uuid('contract_revision_id').notNull(),
    eventId: text('event_id').notNull(),
    consumptionEntityId: uuid('consumption_entity_id').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.dataMode, t.contractRevisionId, t.eventId] }),
    foreignKey({
      name: 'fk_consumption_claim_contract',
      columns: [t.organizationId, t.dataMode, t.contractRevisionId],
      foreignColumns: [
        enterpriseCommercialContractRevisions.organizationId,
        enterpriseCommercialContractRevisions.dataMode,
        enterpriseCommercialContractRevisions.id,
      ],
    }),
    foreignKey({
      name: 'fk_consumption_claim_owner',
      columns: [t.organizationId, t.dataMode, t.consumptionEntityId, t.contractRevisionId],
      foreignColumns: [
        enterpriseContractConsumptions.organizationId,
        enterpriseContractConsumptions.dataMode,
        enterpriseContractConsumptions.id,
        enterpriseContractConsumptions.contractRevisionId,
      ],
    }),
    check('ck_consumption_event_id', sql`length(${t.eventId}) between 1 and 200`),
  ],
)
