import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { organizations, users } from './identity'
import { businessServiceRevisions } from './enterprise-context'
import { calculationRuns } from './projects'
import { serviceWorkloadBindingRevisions } from './enterprise-workloads'

/** 자료 모드·합성 의존을 확인할 때 사용한 매핑 개정을 고정한다. */
export const decisionRunClassificationRefs = pgTable(
  'enterprise_decision_run_classification_refs',
  {
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    alternativeRevisionId: uuid('alternative_revision_id').notNull(),
    componentId: uuid('component_id').notNull(),
    bindingRevisionId: uuid('binding_revision_id').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.alternativeRevisionId, t.componentId, t.bindingRevisionId] }),
    foreignKey({
      name: 'fk_decision_classification_component',
      columns: [t.organizationId, t.alternativeRevisionId, t.dataMode, t.componentId],
      foreignColumns: [
        decisionAlternativeComponents.organizationId,
        decisionAlternativeComponents.alternativeRevisionId,
        decisionAlternativeComponents.dataMode,
        decisionAlternativeComponents.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_decision_classification_binding',
      columns: [t.organizationId, t.dataMode, t.bindingRevisionId],
      foreignColumns: [
        serviceWorkloadBindingRevisions.organizationId,
        serviceWorkloadBindingRevisions.dataMode,
        serviceWorkloadBindingRevisions.id,
      ],
    }).onDelete('restrict'),
  ],
)

/** head·부모·baseline의 순환 FK와 추가 전용 trigger는 대응 migration에서 지연 제약으로 추가한다. */
export const decisionCases = pgTable(
  'enterprise_decision_cases',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'restrict' }),
    dataMode: text('data_mode').notNull(),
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
    uniqueIndex('ux_enterprise_cases_scope_id').on(t.organizationId, t.id, t.dataMode),
    index('ix_enterprise_cases_scope_updated').on(
      t.organizationId,
      t.dataMode,
      t.updatedAt.desc(),
      t.id,
    ),
    check('ck_enterprise_cases_mode', sql`${t.dataMode} in ('demo','customer')`),
    check(
      'ck_enterprise_cases_head',
      sql`${t.generation} >= 0 and (${t.currentRevisionId} is null) = (${t.generation} = 0)`,
    ),
    check('ck_enterprise_cases_updated', sql`${t.updatedAt} >= ${t.createdAt}`),
  ],
)

export const decisionCaseRevisions = pgTable(
  'enterprise_decision_case_revisions',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    caseId: uuid('case_id').notNull(),
    dataMode: text('data_mode').notNull(),
    revisionNo: integer('revision_no').notNull(),
    parentRevisionId: uuid('parent_revision_id'),
    schemaVersion: integer('schema_version').notNull(),
    payloadHash: text('payload_hash').notNull(),
    name: text('name').notNull(),
    state: text('state').notNull(),
    baselineAlternativeRevisionId: uuid('baseline_alternative_revision_id'),
    outcomeDefinitionRevisionId: uuid('outcome_definition_revision_id'),
    requirementRevisionId: uuid('requirement_revision_id'),
    costBoundaryRevisionId: uuid('cost_boundary_revision_id'),
    reviewPolicyRevisionId: uuid('review_policy_revision_id'),
    periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
    periodEnd: timestamp('period_end', { withTimezone: true }).notNull(),
    timeZone: text('time_zone').notNull(),
    currency: text('currency').notNull(),
    costBasis: text('cost_basis').notNull(),
    deadline: timestamp('deadline', { withTimezone: true }),
    payload: jsonb('payload').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
  },
  (t) => [
    foreignKey({
      name: 'fk_enterprise_case_revision_owner',
      columns: [t.organizationId, t.caseId, t.dataMode],
      foreignColumns: [decisionCases.organizationId, decisionCases.id, decisionCases.dataMode],
    }).onDelete('restrict'),
    uniqueIndex('ux_enterprise_case_revision_scope').on(
      t.organizationId,
      t.caseId,
      t.dataMode,
      t.id,
    ),
    uniqueIndex('ux_enterprise_case_revision_scope_id').on(t.organizationId, t.id, t.dataMode),
    uniqueIndex('ux_enterprise_case_revision_no').on(t.organizationId, t.caseId, t.revisionNo),
    check(
      'ck_enterprise_case_revision_no',
      sql`${t.revisionNo} >= 1 and (${t.revisionNo} = 1) = (${t.parentRevisionId} is null)`,
    ),
    check(
      'ck_enterprise_case_revision_ids',
      sql`${t.id} <> ${t.caseId} and ${t.id} is distinct from ${t.parentRevisionId}`,
    ),
    check('ck_enterprise_case_revision_schema', sql`${t.schemaVersion} = 1`),
    check('ck_enterprise_case_revision_hash', sql`${t.payloadHash} ~ '^[a-f0-9]{64}$'`),
    check('ck_enterprise_case_revision_period', sql`${t.periodStart} < ${t.periodEnd}`),
    check(
      'ck_enterprise_case_revision_basis',
      sql`${t.costBasis} in ('cash','period_cost') and ${t.currency} ~ '^[A-Z]{3}$'`,
    ),
    check('ck_enterprise_case_revision_payload', sql`jsonb_typeof(${t.payload}) = 'object'`),
  ],
)

export const decisionAlternativeIdentities = pgTable(
  'enterprise_decision_alternatives',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    caseId: uuid('case_id').notNull(),
    dataMode: text('data_mode').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
  },
  (t) => [
    foreignKey({
      name: 'fk_enterprise_alternative_identity_case',
      columns: [t.organizationId, t.caseId, t.dataMode],
      foreignColumns: [decisionCases.organizationId, decisionCases.id, decisionCases.dataMode],
    }).onDelete('restrict'),
    uniqueIndex('ux_enterprise_alternative_identity_scope').on(t.organizationId, t.id, t.dataMode),
  ],
)

export const decisionAlternativeRevisions = pgTable(
  'enterprise_decision_alternative_revisions',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    alternativeId: uuid('alternative_id').notNull(),
    caseRevisionId: uuid('case_revision_id').notNull(),
    dataMode: text('data_mode').notNull(),
    revisionNo: integer('revision_no').notNull(),
    parentRevisionId: uuid('parent_revision_id'),
    schemaVersion: integer('schema_version').notNull(),
    payloadHash: text('payload_hash').notNull(),
    name: text('name').notNull(),
    changeType: text('change_type').notNull(),
    currency: text('currency').notNull(),
    periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
    periodEnd: timestamp('period_end', { withTimezone: true }).notNull(),
    timeZone: text('time_zone').notNull(),
    outcomeDefinitionRevisionId: uuid('outcome_definition_revision_id'),
    requirementRevisionId: uuid('requirement_revision_id'),
    syntheticDependency: boolean('synthetic_dependency').notNull(),
    payload: jsonb('payload').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
  },
  (t) => [
    foreignKey({
      name: 'fk_enterprise_alternative_revision_identity',
      columns: [t.organizationId, t.alternativeId, t.dataMode],
      foreignColumns: [
        decisionAlternativeIdentities.organizationId,
        decisionAlternativeIdentities.id,
        decisionAlternativeIdentities.dataMode,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_enterprise_alternative_revision_case',
      columns: [t.organizationId, t.caseRevisionId, t.dataMode],
      foreignColumns: [
        decisionCaseRevisions.organizationId,
        decisionCaseRevisions.id,
        decisionCaseRevisions.dataMode,
      ],
    }).onDelete('restrict'),
    uniqueIndex('ux_enterprise_alternative_revision_scope').on(
      t.organizationId,
      t.alternativeId,
      t.dataMode,
      t.id,
    ),
    uniqueIndex('ux_enterprise_alternative_revision_case').on(
      t.organizationId,
      t.caseRevisionId,
      t.dataMode,
      t.id,
    ),
    uniqueIndex('ux_enterprise_alternative_revision_scope_id').on(
      t.organizationId,
      t.id,
      t.dataMode,
    ),
    uniqueIndex('ux_enterprise_alternative_revision_no').on(
      t.organizationId,
      t.alternativeId,
      t.revisionNo,
    ),
    check(
      'ck_enterprise_alternative_revision_no',
      sql`${t.revisionNo} >= 1 and (${t.revisionNo} = 1) = (${t.parentRevisionId} is null)`,
    ),
    check(
      'ck_enterprise_alternative_revision_ids',
      sql`${t.id} <> ${t.alternativeId} and ${t.id} is distinct from ${t.parentRevisionId}`,
    ),
    check('ck_enterprise_alternative_revision_schema', sql`${t.schemaVersion} = 1`),
    check('ck_enterprise_alternative_revision_hash', sql`${t.payloadHash} ~ '^[a-f0-9]{64}$'`),
    check('ck_enterprise_alternative_revision_period', sql`${t.periodStart} < ${t.periodEnd}`),
    check('ck_enterprise_alternative_revision_currency', sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check('ck_enterprise_alternative_revision_payload', sql`jsonb_typeof(${t.payload}) = 'object'`),
  ],
)

export const decisionCaseAlternativeRefs = pgTable(
  'enterprise_decision_case_alternatives',
  {
    organizationId: uuid('organization_id').notNull(),
    caseRevisionId: uuid('case_revision_id').notNull(),
    dataMode: text('data_mode').notNull(),
    alternativeRevisionId: uuid('alternative_revision_id').notNull(),
    displayOrder: integer('display_order').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.caseRevisionId, t.alternativeRevisionId] }),
    foreignKey({
      name: 'fk_enterprise_case_alternative_case',
      columns: [t.organizationId, t.caseRevisionId, t.dataMode],
      foreignColumns: [
        decisionCaseRevisions.organizationId,
        decisionCaseRevisions.id,
        decisionCaseRevisions.dataMode,
      ],
    }).onDelete('restrict'),
    uniqueIndex('ux_enterprise_case_alternative_order').on(t.caseRevisionId, t.displayOrder),
    check('ck_enterprise_case_alternative_order', sql`${t.displayOrder} >= 0`),
  ],
)

export const decisionCaseServiceTargets = pgTable(
  'enterprise_decision_case_service_targets',
  {
    organizationId: uuid('organization_id').notNull(),
    caseRevisionId: uuid('case_revision_id').notNull(),
    dataMode: text('data_mode').notNull(),
    serviceId: uuid('service_id').notNull(),
    serviceRevisionId: uuid('service_revision_id').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.caseRevisionId, t.serviceId] }),
    foreignKey({
      name: 'fk_enterprise_case_service_target_case',
      columns: [t.organizationId, t.caseRevisionId, t.dataMode],
      foreignColumns: [
        decisionCaseRevisions.organizationId,
        decisionCaseRevisions.id,
        decisionCaseRevisions.dataMode,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_enterprise_case_service_target_revision',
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

export const decisionAlternativeComponents = pgTable(
  'enterprise_decision_alternative_components',
  {
    organizationId: uuid('organization_id').notNull(),
    alternativeRevisionId: uuid('alternative_revision_id').notNull(),
    dataMode: text('data_mode').notNull(),
    id: uuid('id').notNull(),
    serviceId: uuid('service_id'),
    serviceRevisionId: uuid('service_revision_id'),
    executionKind: text('execution_kind'),
    calculationRunId: uuid('calculation_run_id'),
    scenarioRevisionId: uuid('scenario_revision_id'),
    executionResultHash: text('execution_result_hash'),
  },
  (t) => [
    primaryKey({ columns: [t.alternativeRevisionId, t.id] }),
    uniqueIndex('ux_enterprise_alternative_component_scope').on(
      t.organizationId,
      t.alternativeRevisionId,
      t.dataMode,
      t.id,
    ),
    foreignKey({
      name: 'fk_enterprise_alternative_component_revision',
      columns: [t.organizationId, t.alternativeRevisionId, t.dataMode],
      foreignColumns: [
        decisionAlternativeRevisions.organizationId,
        decisionAlternativeRevisions.id,
        decisionAlternativeRevisions.dataMode,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_enterprise_alternative_component_service',
      columns: [t.organizationId, t.serviceId, t.dataMode, t.serviceRevisionId],
      foreignColumns: [
        businessServiceRevisions.organizationId,
        businessServiceRevisions.serviceId,
        businessServiceRevisions.dataMode,
        businessServiceRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_enterprise_alternative_component_run_scope',
      columns: [t.organizationId, t.calculationRunId],
      foreignColumns: [calculationRuns.organizationId, calculationRuns.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_enterprise_alternative_component_run_revision',
      columns: [t.scenarioRevisionId, t.calculationRunId],
      foreignColumns: [calculationRuns.revisionId, calculationRuns.id],
    }).onDelete('restrict'),
    check(
      'ck_enterprise_alternative_component_service',
      sql`(${t.serviceId} is null) = (${t.serviceRevisionId} is null)`,
    ),
    check(
      'ck_enterprise_alternative_component_execution',
      sql`(${t.executionKind} is null and ${t.calculationRunId} is null and ${t.scenarioRevisionId} is null and ${t.executionResultHash} is null) or (${t.executionKind} = 'calculation_run' and ${t.calculationRunId} is not null and ${t.scenarioRevisionId} is not null and ${t.executionResultHash} ~ '^[a-f0-9]{64}$')`,
    ),
  ],
)

export const decisionAlternativeCostRefs = pgTable(
  'enterprise_decision_alternative_cost_refs',
  {
    organizationId: uuid('organization_id').notNull(),
    alternativeRevisionId: uuid('alternative_revision_id').notNull(),
    componentId: uuid('component_id').notNull(),
    dataMode: text('data_mode').notNull(),
    id: uuid('id').notNull(),
    economicEventId: uuid('economic_event_id').notNull(),
    sourceLineKey: text('source_line_key').notNull(),
    recognitionBasis: text('recognition_basis').notNull(),
    inclusion: text('inclusion').notNull(),
    includedInEconomicEventId: uuid('included_in_economic_event_id'),
  },
  (t) => [
    primaryKey({ columns: [t.alternativeRevisionId, t.id] }),
    foreignKey({
      name: 'fk_enterprise_alternative_cost_component',
      columns: [t.organizationId, t.alternativeRevisionId, t.dataMode, t.componentId],
      foreignColumns: [
        decisionAlternativeComponents.organizationId,
        decisionAlternativeComponents.alternativeRevisionId,
        decisionAlternativeComponents.dataMode,
        decisionAlternativeComponents.id,
      ],
    }).onDelete('restrict'),
    index('ix_enterprise_alternative_cost_event').on(
      t.organizationId,
      t.dataMode,
      t.economicEventId,
      t.recognitionBasis,
    ),
    check(
      'ck_enterprise_alternative_cost_basis',
      sql`${t.recognitionBasis} in ('cash','period_cost','commitment','incremental','avoidable')`,
    ),
    check(
      'ck_enterprise_alternative_cost_inclusion',
      sql`${t.inclusion} in ('included','excluded','unknown')`,
    ),
  ],
)

export const enterpriseDecisionEvaluations = pgTable(
  'enterprise_decision_evaluations',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    caseRevisionId: uuid('case_revision_id').notNull(),
    baselineAlternativeRevisionId: uuid('baseline_alternative_revision_id').notNull(),
    format: text('format').notNull(),
    version: integer('version').notNull(),
    engineVersion: text('engine_version').notNull(),
    fingerprint: text('fingerprint').notNull(),
    inputManifestHash: text('input_manifest_hash').notNull(),
    resultHash: text('result_hash').notNull(),
    payload: jsonb('payload').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
  },
  (t) => [
    foreignKey({
      name: 'fk_enterprise_evaluation_case',
      columns: [t.organizationId, t.caseRevisionId, t.dataMode],
      foreignColumns: [
        decisionCaseRevisions.organizationId,
        decisionCaseRevisions.id,
        decisionCaseRevisions.dataMode,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_enterprise_evaluation_baseline',
      columns: [t.organizationId, t.caseRevisionId, t.dataMode, t.baselineAlternativeRevisionId],
      foreignColumns: [
        decisionAlternativeRevisions.organizationId,
        decisionAlternativeRevisions.caseRevisionId,
        decisionAlternativeRevisions.dataMode,
        decisionAlternativeRevisions.id,
      ],
    }).onDelete('restrict'),
    uniqueIndex('ux_enterprise_evaluation_scope').on(
      t.organizationId,
      t.caseRevisionId,
      t.dataMode,
      t.id,
    ),
    uniqueIndex('ux_enterprise_evaluation_scope_id').on(t.organizationId, t.id, t.dataMode),
    index('ix_enterprise_evaluation_case_created').on(
      t.organizationId,
      t.caseRevisionId,
      t.createdAt.desc(),
      t.id,
    ),
    check(
      'ck_enterprise_evaluation_format',
      sql`${t.version} = 1 and ((${t.format} = 'ai-cost-dashboard/decision-evaluation' and ${t.engineVersion} = 'enterprise-decision-1.0.0') or (${t.format} = 'ai-cost-dashboard/decision-workflow-evaluation' and ${t.engineVersion} = 'decision-workflow/1') or (${t.format} = 'ai-cost-dashboard/token-supply-chain-evaluation' and ${t.engineVersion} = 'token-supply-chain/1'))`,
    ),
    check(
      'ck_enterprise_evaluation_hashes',
      sql`${t.fingerprint} ~ '^[a-f0-9]{64}$' and ${t.inputManifestHash} ~ '^[a-f0-9]{64}$' and ${t.resultHash} ~ '^[a-f0-9]{64}$'`,
    ),
    check('ck_enterprise_evaluation_payload', sql`jsonb_typeof(${t.payload}) = 'object'`),
  ],
)

export const enterpriseDecisionEvaluationAlternatives = pgTable(
  'enterprise_decision_evaluation_alternatives',
  {
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    evaluationRunId: uuid('evaluation_run_id').notNull(),
    caseRevisionId: uuid('case_revision_id').notNull(),
    alternativeRevisionId: uuid('alternative_revision_id').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.evaluationRunId, t.alternativeRevisionId] }),
    foreignKey({
      name: 'fk_enterprise_evaluation_alternative_run',
      columns: [t.organizationId, t.caseRevisionId, t.dataMode, t.evaluationRunId],
      foreignColumns: [
        enterpriseDecisionEvaluations.organizationId,
        enterpriseDecisionEvaluations.caseRevisionId,
        enterpriseDecisionEvaluations.dataMode,
        enterpriseDecisionEvaluations.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_enterprise_evaluation_alternative_revision',
      columns: [t.organizationId, t.caseRevisionId, t.dataMode, t.alternativeRevisionId],
      foreignColumns: [
        decisionAlternativeRevisions.organizationId,
        decisionAlternativeRevisions.caseRevisionId,
        decisionAlternativeRevisions.dataMode,
        decisionAlternativeRevisions.id,
      ],
    }).onDelete('restrict'),
  ],
)

export const enterpriseDecisionRecords = pgTable(
  'enterprise_decision_records',
  {
    id: uuid('id').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    dataMode: text('data_mode').notNull(),
    caseRevisionId: uuid('case_revision_id').notNull(),
    evaluationRunId: uuid('evaluation_run_id').notNull(),
    selectionType: text('selection_type').notNull(),
    selectedAlternativeRevisionId: uuid('selected_alternative_revision_id'),
    supersedesRecordId: uuid('supersedes_record_id'),
    payload: jsonb('payload').notNull(),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull(),
    recordedBy: uuid('recorded_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
  },
  (t) => [
    foreignKey({
      name: 'fk_enterprise_decision_record_evaluation',
      columns: [t.organizationId, t.caseRevisionId, t.dataMode, t.evaluationRunId],
      foreignColumns: [
        enterpriseDecisionEvaluations.organizationId,
        enterpriseDecisionEvaluations.caseRevisionId,
        enterpriseDecisionEvaluations.dataMode,
        enterpriseDecisionEvaluations.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_enterprise_decision_record_alternative',
      columns: [t.organizationId, t.caseRevisionId, t.dataMode, t.selectedAlternativeRevisionId],
      foreignColumns: [
        decisionAlternativeRevisions.organizationId,
        decisionAlternativeRevisions.caseRevisionId,
        decisionAlternativeRevisions.dataMode,
        decisionAlternativeRevisions.id,
      ],
    }).onDelete('restrict'),
    uniqueIndex('ux_enterprise_decision_record_scope').on(
      t.organizationId,
      t.caseRevisionId,
      t.dataMode,
      t.id,
    ),
    check(
      'ck_enterprise_decision_record_selection',
      sql`(${t.selectionType} = 'select' and ${t.selectedAlternativeRevisionId} is not null) or (${t.selectionType} in ('defer','reject') and ${t.selectedAlternativeRevisionId} is null)`,
    ),
    check('ck_enterprise_decision_record_payload', sql`jsonb_typeof(${t.payload}) = 'object'`),
  ],
)
