import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  foreignKey,
  check,
  primaryKey,
  index,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core'
import { decisionCaseRevisions, decisionAlternativeComponents } from './enterprise-decisions'
import {
  enterpriseResourcePoolRevisions,
  enterpriseCommercialContractRevisions,
  enterprisePortfolioRevisions,
} from './enterprise-investments'

const fields = () => ({
  organizationId: uuid('organization_id').notNull(),
  dataMode: text('data_mode').notNull(),
  targetType: text('target_type').notNull(),
  targetId: uuid('target_id').notNull(),
  resourceRevisionId: uuid('resource_revision_id'),
  contractRevisionId: uuid('contract_revision_id'),
  portfolioRevisionId: uuid('portfolio_revision_id'),
})
type TargetColumns = { [K in keyof ReturnType<typeof fields>]: AnyPgColumn }
function targetChecks(name: string, t: TargetColumns) {
  return [
    check(
      name + '_type',
      sql`(${t.targetType}='resource' and ${t.resourceRevisionId} is not null and ${t.contractRevisionId} is null and ${t.portfolioRevisionId} is null) or (${t.targetType}='contract' and ${t.resourceRevisionId} is null and ${t.contractRevisionId} is not null and ${t.portfolioRevisionId} is null) or (${t.targetType}='portfolio' and ${t.resourceRevisionId} is null and ${t.contractRevisionId} is null and ${t.portfolioRevisionId} is not null)`,
    ),
    foreignKey({
      name: name + '_resource_fk',
      columns: [t.organizationId, t.dataMode, t.targetId, t.resourceRevisionId],
      foreignColumns: [
        enterpriseResourcePoolRevisions.organizationId,
        enterpriseResourcePoolRevisions.dataMode,
        enterpriseResourcePoolRevisions.entityId,
        enterpriseResourcePoolRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: name + '_contract_fk',
      columns: [t.organizationId, t.dataMode, t.targetId, t.contractRevisionId],
      foreignColumns: [
        enterpriseCommercialContractRevisions.organizationId,
        enterpriseCommercialContractRevisions.dataMode,
        enterpriseCommercialContractRevisions.entityId,
        enterpriseCommercialContractRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: name + '_portfolio_fk',
      columns: [t.organizationId, t.dataMode, t.targetId, t.portfolioRevisionId],
      foreignColumns: [
        enterprisePortfolioRevisions.organizationId,
        enterprisePortfolioRevisions.dataMode,
        enterprisePortfolioRevisions.entityId,
        enterprisePortfolioRevisions.id,
      ],
    }).onDelete('restrict'),
  ]
}
export const decisionCaseExternalTargets = pgTable(
  'enterprise_decision_case_external_targets',
  {
    ...fields(),
    caseRevisionId: uuid('case_revision_id').notNull(),
  },
  (t) => [
    primaryKey({
      name: 'decision_case_external_pk',
      columns: [t.caseRevisionId, t.targetType, t.targetId],
    }),
    ...targetChecks('decision_case_external', t),
    foreignKey({
      name: 'decision_case_external_owner_fk',
      columns: [t.organizationId, t.caseRevisionId, t.dataMode],
      foreignColumns: [
        decisionCaseRevisions.organizationId,
        decisionCaseRevisions.id,
        decisionCaseRevisions.dataMode,
      ],
    }).onDelete('restrict'),
    index('ix_case_external_target').on(t.organizationId, t.dataMode, t.targetType, t.targetId),
  ],
)
export const decisionComponentExternalTargets = pgTable(
  'enterprise_decision_component_external_targets',
  {
    ...fields(),
    alternativeRevisionId: uuid('alternative_revision_id').notNull(),
    componentId: uuid('component_id').notNull(),
  },
  (t) => [
    primaryKey({
      name: 'decision_component_external_pk',
      columns: [t.alternativeRevisionId, t.componentId],
    }),
    ...targetChecks('decision_component_external', t),
    foreignKey({
      name: 'decision_component_external_owner_fk',
      columns: [t.organizationId, t.alternativeRevisionId, t.dataMode, t.componentId],
      foreignColumns: [
        decisionAlternativeComponents.organizationId,
        decisionAlternativeComponents.alternativeRevisionId,
        decisionAlternativeComponents.dataMode,
        decisionAlternativeComponents.id,
      ],
    }).onDelete('restrict'),
    index('ix_component_external_target').on(
      t.organizationId,
      t.dataMode,
      t.targetType,
      t.targetId,
    ),
  ],
)
