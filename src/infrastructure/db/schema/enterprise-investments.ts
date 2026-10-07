import { sql } from 'drizzle-orm'
import {
  boolean,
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
} from 'drizzle-orm/pg-core'
import { organizations, users } from './identity'
import { businessServiceRevisions } from './enterprise-context'
import {
  decisionCaseRevisions,
  decisionAlternativeRevisions,
  enterpriseDecisionEvaluations,
} from './enterprise-decisions'
import { measurementDatasetRevisions } from './enterprise-measurements'
import { budgetBaselines } from './budgets'
import { projects } from './projects'
import { referenceReleases } from './reference'
import {
  enterpriseEvidenceRevisions,
  enterpriseApplicabilityRevisions,
} from './enterprise-evidence'
import type { ResourcePoolRevision, ResourceUsageRevision } from '@/domain/enterprise/resource-pool'
import type { ResourceUsageSource } from '@/domain/enterprise/resource-usage-source'
import type { ResourceAllocationRevision } from '@/domain/enterprise/resource-allocation-revision'
import type { CommercialContractRevision } from '@/domain/enterprise/commercial-contract'
import type { PortfolioRevision } from '@/domain/enterprise/portfolio'
import type { ProjectBaselineMappingRevision } from '@/domain/enterprise/project-baseline-mapping'
import type { PortfolioEvaluationDocument } from '@/application/enterprise/dtos/portfolio-evaluation'
import type {
  PortfolioAuthorizationRecord,
  PortfolioDecisionRecord,
} from '@/domain/enterprise/portfolio-authorization'
import type { BudgetCommitmentLink } from '@/domain/enterprise/budget-commitment-link'

const scope = () => ({
  organizationId: uuid('organization_id').notNull(),
  dataMode: text('data_mode').notNull(),
})
function identity(name: string) {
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
    },
    (t) => [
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
    ],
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
    (t) => [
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
        sql`${t.schemaVersion}=1 and ${t.revisionNo}>0 and ${t.id}<>${t.entityId} and ${t.payloadHash} ~ '^[a-f0-9]{64}$' and (${t.parentRevisionId} is null)=(${t.revisionNo}=1)`,
      ),
    ],
  )
}
const period = () => ({
  periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
  periodEnd: timestamp('period_end', { withTimezone: true }).notNull(),
  timeZone: text('time_zone').notNull(),
})
export const enterpriseResourcePools = identity('enterprise_resource_pools')
export const enterpriseResourcePoolRevisions = revision(
  'enterprise_resource_pool_revisions',
  enterpriseResourcePools,
  {
    ...period(),
    currency: text('currency').notNull(),
    lifecycle: text('lifecycle').notNull(),
    unit: text('unit').notNull(),
    populationId: text('population_id').notNull(),
    capacity: text('capacity'),
    payload: jsonb('payload').$type<ResourcePoolRevision>().notNull(),
  },
)
export const enterpriseResourceCostLines = pgTable(
  'enterprise_resource_cost_lines',
  {
    ...scope(),
    poolRevisionId: uuid('pool_revision_id').notNull(),
    id: uuid('id').notNull(),
    economicEventId: uuid('economic_event_id').notNull(),
    recognitionBasis: text('recognition_basis').notNull(),
    sourceLineKey: text('source_line_key').notNull(),
    costStatus: text('cost_status').notNull(),
    amount: text('amount'),
    currency: text('currency').notNull(),
    inclusion: text('inclusion').notNull(),
    includedInEconomicEventId: uuid('included_in_economic_event_id'),
  },
  (t) => [
    primaryKey({ columns: [t.poolRevisionId, t.id] }),
    uniqueIndex('ux_resource_cost_line_scope').on(
      t.organizationId,
      t.dataMode,
      t.poolRevisionId,
      t.id,
    ),
    uniqueIndex('ux_resource_cost_event_basis').on(
      t.poolRevisionId,
      t.economicEventId,
      t.recognitionBasis,
    ),
    foreignKey({
      name: 'fk_investments_004',
      columns: [t.organizationId, t.dataMode, t.poolRevisionId],
      foreignColumns: [
        enterpriseResourcePoolRevisions.organizationId,
        enterpriseResourcePoolRevisions.dataMode,
        enterpriseResourcePoolRevisions.id,
      ],
    }).onDelete('restrict'),
  ],
)
export const enterpriseResourceUsageSources = pgTable(
  'enterprise_resource_usage_sources',
  {
    id: uuid('id').primaryKey(),
    ...scope(),
    poolRevisionId: uuid('pool_revision_id').notNull(),
    serviceId: uuid('service_id').notNull(),
    serviceRevisionId: uuid('service_revision_id').notNull(),
    kind: text('kind').notNull(),
    measurementDatasetRevisionId: uuid('measurement_dataset_revision_id'),
    payloadHash: text('payload_hash').notNull(),
    payload: jsonb('payload').$type<ResourceUsageSource>().notNull(),
  },
  (t) => [
    uniqueIndex('ux_resource_usage_source_scope').on(t.organizationId, t.dataMode, t.id),
    uniqueIndex('ux_resource_usage_source_refs').on(
      t.organizationId,
      t.dataMode,
      t.poolRevisionId,
      t.serviceRevisionId,
      t.kind,
      t.id,
    ),
    foreignKey({
      name: 'fk_investments_005',
      columns: [t.organizationId, t.dataMode, t.poolRevisionId],
      foreignColumns: [
        enterpriseResourcePoolRevisions.organizationId,
        enterpriseResourcePoolRevisions.dataMode,
        enterpriseResourcePoolRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_investments_006',
      columns: [t.organizationId, t.serviceId, t.dataMode, t.serviceRevisionId],
      foreignColumns: [
        businessServiceRevisions.organizationId,
        businessServiceRevisions.serviceId,
        businessServiceRevisions.dataMode,
        businessServiceRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_investments_007',
      columns: [t.organizationId, t.dataMode, t.serviceId, t.measurementDatasetRevisionId],
      foreignColumns: [
        measurementDatasetRevisions.organizationId,
        measurementDatasetRevisions.dataMode,
        measurementDatasetRevisions.serviceId,
        measurementDatasetRevisions.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_resource_usage_source_actual',
      sql`(${t.kind}='actual' and ${t.measurementDatasetRevisionId} is not null) or (${t.kind}<>'actual' and ${t.measurementDatasetRevisionId} is null) or (${t.kind}='actual' and ${t.dataMode}='demo' and ${t.measurementDatasetRevisionId} is null and ${t.payload}->>'datumBasis'='assumed' and ${t.payload}->>'syntheticDependency'='true')`,
    ),
  ],
)
export const enterpriseResourceUsageIdentities = identity('enterprise_resource_usage_identities')
export const enterpriseResourceUsageRevisions = revision(
  'enterprise_resource_usage_revisions',
  enterpriseResourceUsageIdentities,
  {
    poolRevisionId: uuid('pool_revision_id').notNull(),
    serviceRevisionId: uuid('service_revision_id').notNull(),
    sourceUsageId: uuid('source_usage_id').notNull(),
    kind: text('kind').notNull(),
    payload: jsonb('payload').$type<ResourceUsageRevision>().notNull(),
  },
)
export const enterpriseResourceUsageSourceRefs = pgTable(
  'enterprise_resource_usage_source_refs',
  {
    ...scope(),
    usageRevisionId: uuid('usage_revision_id').primaryKey(),
    sourceUsageId: uuid('source_usage_id').notNull(),
  },
  (t) => [
    uniqueIndex('ux_resource_source_once').on(t.organizationId, t.dataMode, t.sourceUsageId),
    foreignKey({
      name: 'fk_investments_008',
      columns: [t.organizationId, t.dataMode, t.usageRevisionId],
      foreignColumns: [
        enterpriseResourceUsageRevisions.organizationId,
        enterpriseResourceUsageRevisions.dataMode,
        enterpriseResourceUsageRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_investments_009',
      columns: [t.organizationId, t.dataMode, t.sourceUsageId],
      foreignColumns: [
        enterpriseResourceUsageSources.organizationId,
        enterpriseResourceUsageSources.dataMode,
        enterpriseResourceUsageSources.id,
      ],
    }).onDelete('restrict'),
  ],
)
export const enterpriseResourceAllocations = identity('enterprise_resource_allocations')
export const enterpriseResourceAllocationSources = pgTable(
  'enterprise_resource_allocation_sources',
  {
    ...scope(),
    allocationId: uuid('allocation_id').primaryKey(),
    poolRevisionId: uuid('pool_revision_id').notNull(),
    sourceCostLineId: uuid('source_cost_line_id').notNull(),
  },
  (t) => [
    uniqueIndex('ux_resource_allocation_source_once').on(
      t.organizationId,
      t.dataMode,
      t.poolRevisionId,
      t.sourceCostLineId,
    ),
    foreignKey({
      name: 'fk_investments_010',
      columns: [t.organizationId, t.dataMode, t.allocationId],
      foreignColumns: [
        enterpriseResourceAllocations.organizationId,
        enterpriseResourceAllocations.dataMode,
        enterpriseResourceAllocations.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_investments_011',
      columns: [t.organizationId, t.dataMode, t.poolRevisionId, t.sourceCostLineId],
      foreignColumns: [
        enterpriseResourceCostLines.organizationId,
        enterpriseResourceCostLines.dataMode,
        enterpriseResourceCostLines.poolRevisionId,
        enterpriseResourceCostLines.id,
      ],
    }).onDelete('restrict'),
  ],
)
export const enterpriseResourceAllocationRevisions = revision(
  'enterprise_resource_allocation_revisions',
  enterpriseResourceAllocations,
  {
    poolRevisionId: uuid('pool_revision_id').notNull(),
    sourceCostLineId: uuid('source_cost_line_id').notNull(),
    totalAmount: text('total_amount').notNull(),
    unallocatedAmount: text('unallocated_amount').notNull(),
    currency: text('currency').notNull(),
    unroundedUnallocatedNumerator: text('unrounded_unallocated_numerator').notNull(),
    unroundedUnallocatedDenominator: text('unrounded_unallocated_denominator').notNull(),
    payload: jsonb('payload').$type<ResourceAllocationRevision>().notNull(),
  },
)
export const enterpriseResourceAllocationRecipients = pgTable(
  'enterprise_resource_allocation_recipients',
  {
    ...scope(),
    allocationRevisionId: uuid('allocation_revision_id').notNull(),
    serviceId: uuid('service_id').notNull(),
    serviceRevisionId: uuid('service_revision_id').notNull(),
    weight: text('weight').notNull(),
    amount: text('amount').notNull(),
    unroundedNumerator: text('unrounded_numerator').notNull(),
    unroundedDenominator: text('unrounded_denominator').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.allocationRevisionId, t.serviceRevisionId] }),
    foreignKey({
      name: 'fk_investments_012',
      columns: [t.organizationId, t.dataMode, t.allocationRevisionId],
      foreignColumns: [
        enterpriseResourceAllocationRevisions.organizationId,
        enterpriseResourceAllocationRevisions.dataMode,
        enterpriseResourceAllocationRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_investments_013',
      columns: [t.organizationId, t.serviceId, t.dataMode, t.serviceRevisionId],
      foreignColumns: [
        businessServiceRevisions.organizationId,
        businessServiceRevisions.serviceId,
        businessServiceRevisions.dataMode,
        businessServiceRevisions.id,
      ],
    }).onDelete('restrict'),
  ],
)
export const enterpriseCommercialContracts = identity('enterprise_commercial_contracts')
export const enterpriseCommercialContractRevisions = revision(
  'enterprise_commercial_contract_revisions',
  enterpriseCommercialContracts,
  {
    ...period(),
    currency: text('currency').notNull(),
    status: text('status').notNull(),
    publicPriceReleaseId: text('public_price_release_id').references(() => referenceReleases.id, {
      onDelete: 'restrict',
    }),
    payload: jsonb('payload').$type<CommercialContractRevision>().notNull(),
  },
)
export const enterpriseCommercialCashEvents = pgTable(
  'enterprise_commercial_cash_events',
  {
    ...scope(),
    contractRevisionId: uuid('contract_revision_id').notNull(),
    id: text('id').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull(),
    amount: text('amount').notNull(),
    currency: text('currency').notNull(),
    kind: text('kind').notNull(),
    paymentStatus: text('payment_status').notNull(),
    confidence: text('confidence').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.contractRevisionId, t.id] }),
    uniqueIndex('ux_commercial_cash_event_scope').on(
      t.organizationId,
      t.dataMode,
      t.contractRevisionId,
      t.id,
    ),
    foreignKey({
      name: 'fk_investments_014',
      columns: [t.organizationId, t.dataMode, t.contractRevisionId],
      foreignColumns: [
        enterpriseCommercialContractRevisions.organizationId,
        enterpriseCommercialContractRevisions.dataMode,
        enterpriseCommercialContractRevisions.id,
      ],
    }).onDelete('restrict'),
  ],
)
export const enterpriseCommercialSourceRefs = pgTable(
  'enterprise_commercial_source_refs',
  {
    ...scope(),
    scopeKey: text('scope_key').notNull(),
    contractRevisionId: uuid('contract_revision_id').notNull(),
    evidenceRevisionId: uuid('evidence_revision_id').notNull(),
    applicabilityId: uuid('applicability_id').notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fk_commercial_source_evidence',
      columns: [t.scopeKey, t.evidenceRevisionId],
      foreignColumns: [enterpriseEvidenceRevisions.scopeKey, enterpriseEvidenceRevisions.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_commercial_source_applicability',
      columns: [t.scopeKey, t.evidenceRevisionId, t.applicabilityId],
      foreignColumns: [
        enterpriseApplicabilityRevisions.scopeKey,
        enterpriseApplicabilityRevisions.evidenceRevisionId,
        enterpriseApplicabilityRevisions.id,
      ],
    }).onDelete('restrict'),
    primaryKey({ columns: [t.contractRevisionId, t.evidenceRevisionId, t.applicabilityId] }),
    foreignKey({
      name: 'fk_investments_015',
      columns: [t.organizationId, t.dataMode, t.contractRevisionId],
      foreignColumns: [
        enterpriseCommercialContractRevisions.organizationId,
        enterpriseCommercialContractRevisions.dataMode,
        enterpriseCommercialContractRevisions.id,
      ],
    }).onDelete('restrict'),
  ],
)
export const enterprisePortfolios = identity('enterprise_portfolios')
export const enterprisePortfolioRevisions = revision(
  'enterprise_portfolio_revisions',
  enterprisePortfolios,
  {
    ...period(),
    currency: text('currency').notNull(),
    baselineRevisionId: uuid('baseline_revision_id'),
    payload: jsonb('payload').$type<PortfolioRevision>().notNull(),
  },
)
export const enterprisePortfolioChoices = pgTable(
  'enterprise_portfolio_choices',
  {
    ...scope(),
    portfolioRevisionId: uuid('portfolio_revision_id').notNull(),
    id: uuid('id').notNull(),
    caseRevisionId: uuid('case_revision_id').notNull(),
    alternativeRevisionId: uuid('alternative_revision_id').notNull(),
    evaluationRunId: uuid('evaluation_run_id').notNull(),
    selected: boolean('selected').notNull(),
    evaluationFingerprint: text('evaluation_fingerprint').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.portfolioRevisionId, t.id] }),
    uniqueIndex('ux_portfolio_choice_scope').on(
      t.organizationId,
      t.dataMode,
      t.portfolioRevisionId,
      t.id,
    ),
    foreignKey({
      name: 'fk_investments_016',
      columns: [t.organizationId, t.dataMode, t.portfolioRevisionId],
      foreignColumns: [
        enterprisePortfolioRevisions.organizationId,
        enterprisePortfolioRevisions.dataMode,
        enterprisePortfolioRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_investments_017',
      columns: [t.organizationId, t.caseRevisionId, t.dataMode],
      foreignColumns: [
        decisionCaseRevisions.organizationId,
        decisionCaseRevisions.id,
        decisionCaseRevisions.dataMode,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_investments_018',
      columns: [t.organizationId, t.alternativeRevisionId, t.dataMode],
      foreignColumns: [
        decisionAlternativeRevisions.organizationId,
        decisionAlternativeRevisions.id,
        decisionAlternativeRevisions.dataMode,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_investments_019',
      columns: [t.organizationId, t.dataMode, t.evaluationRunId],
      foreignColumns: [
        enterpriseDecisionEvaluations.organizationId,
        enterpriseDecisionEvaluations.dataMode,
        enterpriseDecisionEvaluations.id,
      ],
    }).onDelete('restrict'),
  ],
)
export const enterprisePortfolioDependencies = pgTable(
  'enterprise_portfolio_dependencies',
  {
    ...scope(),
    portfolioRevisionId: uuid('portfolio_revision_id').notNull(),
    choiceId: uuid('choice_id').notNull(),
    prerequisiteChoiceId: uuid('prerequisite_choice_id').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.portfolioRevisionId, t.choiceId, t.prerequisiteChoiceId] }),
    foreignKey({
      name: 'fk_investments_020',
      columns: [t.organizationId, t.dataMode, t.portfolioRevisionId, t.choiceId],
      foreignColumns: [
        enterprisePortfolioChoices.organizationId,
        enterprisePortfolioChoices.dataMode,
        enterprisePortfolioChoices.portfolioRevisionId,
        enterprisePortfolioChoices.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_investments_021',
      columns: [t.organizationId, t.dataMode, t.portfolioRevisionId, t.prerequisiteChoiceId],
      foreignColumns: [
        enterprisePortfolioChoices.organizationId,
        enterprisePortfolioChoices.dataMode,
        enterprisePortfolioChoices.portfolioRevisionId,
        enterprisePortfolioChoices.id,
      ],
    }).onDelete('restrict'),
  ],
)
export const enterprisePortfolioResourceRefs = pgTable(
  'enterprise_portfolio_resource_refs',
  {
    ...scope(),
    portfolioRevisionId: uuid('portfolio_revision_id').notNull(),
    poolRevisionId: uuid('pool_revision_id').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.portfolioRevisionId, t.poolRevisionId] }),
    foreignKey({
      name: 'fk_investments_022',
      columns: [t.organizationId, t.dataMode, t.portfolioRevisionId],
      foreignColumns: [
        enterprisePortfolioRevisions.organizationId,
        enterprisePortfolioRevisions.dataMode,
        enterprisePortfolioRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_investments_023',
      columns: [t.organizationId, t.dataMode, t.poolRevisionId],
      foreignColumns: [
        enterpriseResourcePoolRevisions.organizationId,
        enterpriseResourcePoolRevisions.dataMode,
        enterpriseResourcePoolRevisions.id,
      ],
    }).onDelete('restrict'),
  ],
)
export const enterprisePortfolioUsageRefs = pgTable(
  'enterprise_portfolio_usage_refs',
  {
    ...scope(),
    portfolioRevisionId: uuid('portfolio_revision_id').notNull(),
    choiceId: uuid('choice_id').notNull(),
    usageRevisionId: uuid('usage_revision_id').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.portfolioRevisionId, t.choiceId, t.usageRevisionId] }),
    foreignKey({
      name: 'fk_investments_024',
      columns: [t.organizationId, t.dataMode, t.portfolioRevisionId, t.choiceId],
      foreignColumns: [
        enterprisePortfolioChoices.organizationId,
        enterprisePortfolioChoices.dataMode,
        enterprisePortfolioChoices.portfolioRevisionId,
        enterprisePortfolioChoices.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_investments_025',
      columns: [t.organizationId, t.dataMode, t.usageRevisionId],
      foreignColumns: [
        enterpriseResourceUsageRevisions.organizationId,
        enterpriseResourceUsageRevisions.dataMode,
        enterpriseResourceUsageRevisions.id,
      ],
    }).onDelete('restrict'),
  ],
)
export const enterprisePortfolioEvaluations = pgTable(
  'enterprise_portfolio_evaluations',
  {
    id: uuid('id').primaryKey(),
    ...scope(),
    portfolioRevisionId: uuid('portfolio_revision_id').notNull(),
    fingerprint: text('fingerprint').notNull(),
    inputManifestHash: text('input_manifest_hash').notNull(),
    resultHash: text('result_hash').notNull(),
    format: text('format').notNull(),
    version: integer('version').notNull(),
    engineVersion: text('engine_version').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    payload: jsonb('payload').$type<PortfolioEvaluationDocument>().notNull(),
  },
  (t) => [
    uniqueIndex('ux_portfolio_evaluation_scope').on(t.organizationId, t.dataMode, t.id),
    uniqueIndex('ux_portfolio_evaluation_revision').on(
      t.organizationId,
      t.dataMode,
      t.portfolioRevisionId,
      t.id,
    ),
    foreignKey({
      name: 'fk_investments_026',
      columns: [t.organizationId, t.dataMode, t.portfolioRevisionId],
      foreignColumns: [
        enterprisePortfolioRevisions.organizationId,
        enterprisePortfolioRevisions.dataMode,
        enterprisePortfolioRevisions.id,
      ],
    }).onDelete('restrict'),
  ],
)
export const enterprisePortfolioDecisions = pgTable(
  'enterprise_portfolio_decisions',
  {
    id: uuid('id').primaryKey(),
    ...scope(),
    portfolioId: uuid('portfolio_id').notNull(),
    portfolioRevisionId: uuid('portfolio_revision_id').notNull(),
    evaluationRunId: uuid('evaluation_run_id').notNull(),
    supersedesRecordId: uuid('supersedes_record_id'),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull(),
    recordedBy: uuid('recorded_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    payloadHash: text('payload_hash').notNull(),
    payload: jsonb('payload').$type<PortfolioDecisionRecord>().notNull(),
  },
  (t) => [
    uniqueIndex('ux_portfolio_decision_scope').on(t.organizationId, t.dataMode, t.id),
    foreignKey({
      name: 'fk_investments_027',
      columns: [t.organizationId, t.dataMode, t.portfolioId, t.portfolioRevisionId],
      foreignColumns: [
        enterprisePortfolioRevisions.organizationId,
        enterprisePortfolioRevisions.dataMode,
        enterprisePortfolioRevisions.entityId,
        enterprisePortfolioRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_investments_028',
      columns: [t.organizationId, t.dataMode, t.portfolioRevisionId, t.evaluationRunId],
      foreignColumns: [
        enterprisePortfolioEvaluations.organizationId,
        enterprisePortfolioEvaluations.dataMode,
        enterprisePortfolioEvaluations.portfolioRevisionId,
        enterprisePortfolioEvaluations.id,
      ],
    }).onDelete('restrict'),
  ],
)
export const enterprisePortfolioAuthorizations = pgTable(
  'enterprise_portfolio_authorizations',
  {
    id: uuid('id').primaryKey(),
    ...scope(),
    portfolioId: uuid('portfolio_id').notNull(),
    portfolioRevisionId: uuid('portfolio_revision_id').notNull(),
    evaluationRunId: uuid('evaluation_run_id').notNull(),
    supersedesAuthorizationId: uuid('supersedes_authorization_id'),
    ...period(),
    budgetBasis: text('budget_basis').notNull(),
    currency: text('currency').notNull(),
    limit: text('limit').notNull(),
    approvedAt: timestamp('approved_at', { withTimezone: true }).notNull(),
    approvedBy: uuid('approved_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    payloadHash: text('payload_hash').notNull(),
    payload: jsonb('payload').$type<PortfolioAuthorizationRecord>().notNull(),
  },
  (t) => [
    uniqueIndex('ux_portfolio_authorization_scope').on(t.organizationId, t.dataMode, t.id),
    uniqueIndex('ux_portfolio_authorization_owner').on(
      t.organizationId,
      t.dataMode,
      t.portfolioId,
      t.id,
    ),
    foreignKey({
      name: 'fk_investments_029',
      columns: [t.organizationId, t.dataMode, t.portfolioId, t.portfolioRevisionId],
      foreignColumns: [
        enterprisePortfolioRevisions.organizationId,
        enterprisePortfolioRevisions.dataMode,
        enterprisePortfolioRevisions.entityId,
        enterprisePortfolioRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_investments_030',
      columns: [t.organizationId, t.dataMode, t.portfolioRevisionId, t.evaluationRunId],
      foreignColumns: [
        enterprisePortfolioEvaluations.organizationId,
        enterprisePortfolioEvaluations.dataMode,
        enterprisePortfolioEvaluations.portfolioRevisionId,
        enterprisePortfolioEvaluations.id,
      ],
    }).onDelete('restrict'),
  ],
)
export const enterprisePortfolioAuthorizationHeads = pgTable(
  'enterprise_portfolio_authorization_heads',
  {
    ...scope(),
    portfolioId: uuid('portfolio_id').primaryKey(),
    authorizationId: uuid('authorization_id'),
    decisionRecordId: uuid('decision_record_id'),
  },
  (t) => [
    foreignKey({
      name: 'fk_investments_031',
      columns: [t.organizationId, t.dataMode, t.portfolioId],
      foreignColumns: [
        enterprisePortfolios.organizationId,
        enterprisePortfolios.dataMode,
        enterprisePortfolios.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_investments_032',
      columns: [t.organizationId, t.dataMode, t.portfolioId, t.authorizationId],
      foreignColumns: [
        enterprisePortfolioAuthorizations.organizationId,
        enterprisePortfolioAuthorizations.dataMode,
        enterprisePortfolioAuthorizations.portfolioId,
        enterprisePortfolioAuthorizations.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_investments_033',
      columns: [t.organizationId, t.dataMode, t.decisionRecordId],
      foreignColumns: [
        enterprisePortfolioDecisions.organizationId,
        enterprisePortfolioDecisions.dataMode,
        enterprisePortfolioDecisions.id,
      ],
    }).onDelete('restrict'),
  ],
)
export const enterpriseBaselineMappings = identity('enterprise_baseline_mappings')
export const enterpriseBaselineMappingSources = pgTable(
  'enterprise_baseline_mapping_sources',
  {
    ...scope(),
    mappingId: uuid('mapping_id').primaryKey(),
    baselineId: uuid('baseline_id').notNull(),
    projectId: uuid('project_id').notNull(),
  },
  (t) => [
    uniqueIndex('ux_baseline_mapping_source').on(t.organizationId, t.dataMode, t.baselineId),
    foreignKey({
      name: 'fk_investments_034',
      columns: [t.organizationId, t.dataMode, t.mappingId],
      foreignColumns: [
        enterpriseBaselineMappings.organizationId,
        enterpriseBaselineMappings.dataMode,
        enterpriseBaselineMappings.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_investments_035',
      columns: [t.projectId, t.baselineId],
      foreignColumns: [budgetBaselines.projectId, budgetBaselines.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_investments_036',
      columns: [t.organizationId, t.projectId],
      foreignColumns: [projects.organizationId, projects.id],
    }).onDelete('restrict'),
  ],
)
export const enterpriseBaselineMappingRevisions = revision(
  'enterprise_baseline_mapping_revisions',
  enterpriseBaselineMappings,
  {
    baselineId: uuid('baseline_id').notNull(),
    projectId: uuid('project_id').notNull(),
    sourceSnapshotHash: text('source_snapshot_hash').notNull(),
    ...period(),
    budgetBasis: text('budget_basis').notNull(),
    amount: text('amount').notNull(),
    currency: text('currency').notNull(),
    payload: jsonb('payload').$type<ProjectBaselineMappingRevision>().notNull(),
  },
)
export const enterpriseBudgetAllocations = pgTable(
  'enterprise_budget_allocations',
  {
    id: uuid('id').primaryKey(),
    ...scope(),
    portfolioId: uuid('portfolio_id').notNull(),
    currentLinkId: uuid('current_link_id'),
  },
  (t) => [
    uniqueIndex('ux_budget_allocation_scope').on(t.organizationId, t.dataMode, t.id),
    foreignKey({
      name: 'fk_investments_037',
      columns: [t.organizationId, t.dataMode, t.portfolioId],
      foreignColumns: [
        enterprisePortfolios.organizationId,
        enterprisePortfolios.dataMode,
        enterprisePortfolios.id,
      ],
    }).onDelete('restrict'),
  ],
)
export const enterpriseBudgetLinks = pgTable(
  'enterprise_budget_links',
  {
    id: uuid('id').primaryKey(),
    ...scope(),
    allocationId: uuid('allocation_id').notNull(),
    authorizationId: uuid('authorization_id').notNull(),
    portfolioRevisionId: uuid('portfolio_revision_id').notNull(),
    supersedesLinkId: uuid('supersedes_link_id'),
    splitGroupId: uuid('split_group_id'),
    baselineMappingRevisionId: uuid('baseline_mapping_revision_id'),
    baselineId: uuid('baseline_id').references(() => budgetBaselines.id, { onDelete: 'restrict' }),
    ...period(),
    amount: text('amount').notNull(),
    currency: text('currency').notNull(),
    budgetBasis: text('budget_basis').notNull(),
    status: text('status').notNull(),
    payloadHash: text('payload_hash').notNull(),
    payload: jsonb('payload').$type<BudgetCommitmentLink>().notNull(),
  },
  (t) => [
    uniqueIndex('ux_budget_link_scope').on(t.organizationId, t.dataMode, t.id),
    uniqueIndex('ux_budget_link_allocation').on(t.organizationId, t.dataMode, t.allocationId, t.id),
    foreignKey({
      name: 'fk_investments_038',
      columns: [t.organizationId, t.dataMode, t.allocationId],
      foreignColumns: [
        enterpriseBudgetAllocations.organizationId,
        enterpriseBudgetAllocations.dataMode,
        enterpriseBudgetAllocations.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_investments_039',
      columns: [t.organizationId, t.dataMode, t.authorizationId],
      foreignColumns: [
        enterprisePortfolioAuthorizations.organizationId,
        enterprisePortfolioAuthorizations.dataMode,
        enterprisePortfolioAuthorizations.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_investments_040',
      columns: [t.organizationId, t.dataMode, t.portfolioRevisionId],
      foreignColumns: [
        enterprisePortfolioRevisions.organizationId,
        enterprisePortfolioRevisions.dataMode,
        enterprisePortfolioRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_investments_041',
      columns: [t.organizationId, t.dataMode, t.baselineMappingRevisionId],
      foreignColumns: [
        enterpriseBaselineMappingRevisions.organizationId,
        enterpriseBaselineMappingRevisions.dataMode,
        enterpriseBaselineMappingRevisions.id,
      ],
    }).onDelete('restrict'),
    check(
      'ck_budget_link_status',
      sql`${t.status} in ('reserved','linked','released') and (${t.status}='linked')=(${t.baselineId} is not null) and (${t.baselineId} is null)=(${t.baselineMappingRevisionId} is null)`,
    ),
  ],
)
export const enterpriseAllocationCashRefs = pgTable(
  'enterprise_allocation_cash_refs',
  {
    ...scope(),
    allocationId: uuid('allocation_id').notNull(),
    contractRevisionId: uuid('contract_revision_id').notNull(),
    cashEventId: text('cash_event_id').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.allocationId, t.contractRevisionId, t.cashEventId] }),
    uniqueIndex('ux_allocation_paid_source_once').on(
      t.organizationId,
      t.dataMode,
      t.contractRevisionId,
      t.cashEventId,
    ),
    foreignKey({
      name: 'fk_investments_042',
      columns: [t.organizationId, t.dataMode, t.allocationId],
      foreignColumns: [
        enterpriseBudgetAllocations.organizationId,
        enterpriseBudgetAllocations.dataMode,
        enterpriseBudgetAllocations.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_investments_043',
      columns: [t.organizationId, t.dataMode, t.contractRevisionId, t.cashEventId],
      foreignColumns: [
        enterpriseCommercialCashEvents.organizationId,
        enterpriseCommercialCashEvents.dataMode,
        enterpriseCommercialCashEvents.contractRevisionId,
        enterpriseCommercialCashEvents.id,
      ],
    }).onDelete('restrict'),
  ],
)
