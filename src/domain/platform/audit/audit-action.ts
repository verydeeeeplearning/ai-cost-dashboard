export interface AuditActionSpecification {
  readonly target: string
  readonly details: readonly string[]
  readonly beforeRevision: boolean
  readonly afterRevision: boolean
}

const spec = (
  target: string,
  details: readonly string[] = [],
  beforeRevision = false,
  afterRevision = false,
): AuditActionSpecification => ({ target, details, beforeRevision, afterRevision })

const revisionSpec = (target: string): AuditActionSpecification =>
  spec(target, ['revisionId', 'generation', 'dataMode'], false, true)
const evidenceSpec = (): AuditActionSpecification =>
  spec('enterprise_evidence', ['revisionId', 'generation', 'dataMode', 'reasonCode'], false, true)
const providerSpec = () =>
  spec(
    'provider_offering',
    ['dataMode', 'channel', 'syntheticDependency', 'reasonCode'],
    false,
    true,
  )
const operatingSpec = (target: string): AuditActionSpecification =>
  spec(target, ['serviceId', 'revisionId', 'generation', 'dataMode'], false, true)

const observationSpec = (afterRevision = false, beforeRevision = false) =>
  spec(
    'enterprise_observation',
    ['revisionId', 'generation', 'recordKind', 'sourceHash'],
    beforeRevision,
    afterRevision,
  )

/** 감사 기록에 허용하는 동작과 필드의 단일 정의다. */
export const AUDIT_ACTION_SPECS = {
  'enterprise.followup_comparison_recorded': spec(
    'enterprise_followup_comparison',
    ['evaluationRunId', 'fingerprint', 'syntheticDependency'],
    false,
    true,
  ),
  'enterprise.application_coverage_recorded': spec(
    'enterprise_application_coverage',
    ['executionObservationRevisionId', 'sourceFactRevisionId', 'syntheticDependency'],
    false,
    true,
  ),
  'enterprise.value_attribution_recorded': spec(
    'enterprise_value_attribution',
    ['comparisonId', 'valueClaimRevisionId', 'syntheticDependency'],
    false,
    true,
  ),
  'enterprise.decision_monitor_registered': spec(
    'enterprise_decision_monitor',
    ['conditionRevisionId', 'policyHash', 'syntheticDependency'],
    false,
    true,
  ),
  'enterprise.execution_plan_changed': spec(
    'enterprise_execution_plan',
    ['revisionId', 'generation', 'state'],
    false,
    true,
  ),
  'enterprise.review_request_changed': spec(
    'enterprise_review_request',
    ['revisionId', 'generation', 'state'],
    false,
    true,
  ),
  'enterprise.work_item_managed': spec(
    'enterprise_work_item',
    ['revisionId', 'generation', 'commandKind'],
    true,
    true,
  ),
  'enterprise.work_signal_changed': spec(
    'enterprise_work_item',
    ['revisionId', 'generation', 'occurrence', 'transition', 'notify'],
    false,
    true,
  ),
  'enterprise.quality_binding_registered': spec('enterprise_quality_binding', [], false, true),
  'enterprise.payment_classification_recorded': spec(
    'enterprise_payment_classification',
    ['evaluationRunId', 'fingerprint', 'lineCount'],
    false,
    true,
  ),
  'enterprise.quality_binding_withdrawn': spec('enterprise_quality_binding', [], true, true),
  'enterprise.analysis_model_fixed': spec(
    'enterprise_analysis_model',
    ['dataMode', 'modelPolicy', 'temporalPolicy'],
    false,
    true,
  ),
  'enterprise.analysis_job_requested': spec('enterprise_analysis_job', [
    'dataMode',
    'generation',
    'statusCode',
  ]),
  'enterprise.analysis_job_transitioned': spec('enterprise_analysis_job', [
    'dataMode',
    'generation',
    'statusCode',
  ]),
  'enterprise.feed_sync_requested': spec('enterprise_feed_sync_run', [
    'dataMode',
    'generation',
    'statusCode',
  ]),
  'enterprise.feed_sync_transitioned': spec('enterprise_feed_sync_run', [
    'dataMode',
    'generation',
    'statusCode',
  ]),
  'enterprise.feed_mapping_revised': spec('decision_feed_mapping', [
    'dataMode',
    'revisionId',
    'generation',
  ]),
  'enterprise.fact_batch_recorded': spec('enterprise_fact_batch', [
    'dataMode',
    'acceptedCount',
    'duplicateCount',
    'rejectedCount',
    'statusCode',
  ]),
  'provider.offering.created': providerSpec(),
  'provider.offering.revised': providerSpec(),
  'provider.price.recorded': providerSpec(),
  'provider.applicability.recorded': providerSpec(),
  'provider.input.frozen': providerSpec(),
  'enterprise.customer_review_materials_revised': spec(
    'enterprise_customer_review',
    [
      'logicalCommandId',
      'reviewRevisionId',
      'materialManifestHash',
      'generation',
      'relationship',
      'syntheticDependency',
    ],
    true,
    true,
  ),
  'enterprise.customer_review_evaluated': spec(
    'enterprise_customer_review_evaluation',
    [
      'logicalCommandId',
      'reviewId',
      'reviewRevisionId',
      'materialRevisionId',
      'materialManifestHash',
      'runId',
      'inputHash',
      'resultHash',
      'engineVersion',
      'syntheticDependency',
    ],
    false,
    true,
  ),
  'enterprise.billing_demo_admitted': spec(
    'billing_import',
    ['revisionId', 'dataMode', 'sourceHash'],
    false,
    true,
  ),
  'enterprise.billing_scope_mapping_revised': operatingSpec('billing_scope_mapping'),
  'enterprise.customer_review_created': spec(
    'enterprise_customer_review',
    ['fixtureRevisionId', 'relationship', 'dataMode', 'status', 'logicalCommandId'],
    false,
    true,
  ),
  'enterprise.project_workload_registered': spec(
    'project_workload',
    ['projectId', 'projectWorkloadId', 'scenarioRevisionId', 'revisionId', 'dataMode'],
    false,
    true,
  ),
  'enterprise.workload_binding_revised': spec(
    'workload_binding',
    [
      'projectId',
      'projectWorkloadId',
      'scenarioRevisionId',
      'revisionId',
      'dataMode',
      'generation',
    ],
    false,
    true,
  ),
  'enterprise.workload_split_policy_revised': spec(
    'workload_split_policy',
    [
      'projectId',
      'projectWorkloadId',
      'scenarioRevisionId',
      'revisionId',
      'dataMode',
      'generation',
    ],
    false,
    true,
  ),
  'enterprise.outcome_definition_revised': operatingSpec('outcome_definition'),
  'enterprise.requirement_revised': operatingSpec('workload_requirement'),
  'enterprise.operating_model_revised': operatingSpec('operating_model'),
  'enterprise.demand_policy_revised': operatingSpec('demand_policy'),
  'enterprise.redeployment_plan_revised': operatingSpec('redeployment_plan'),
  'enterprise.redeployment_event_recorded': spec(
    'redeployment_plan',
    ['serviceId', 'revisionId', 'generation', 'dataMode', 'eventId', 'stage'],
    false,
    true,
  ),
  'enterprise.measurement.previewed': observationSpec(),
  'enterprise.measurement.validated': observationSpec(),
  'enterprise.measurement.rejected': observationSpec(),
  'enterprise.measurement.confirmed': observationSpec(true),
  'enterprise.measurement.replaced': observationSpec(true, true),
  'enterprise.observation.revised': observationSpec(true),
  'enterprise.observation.evaluated': observationSpec(true),
  'enterprise.tca_evaluated': spec('tca_evaluation', [
    'runId',
    'inputHash',
    'resultHash',
    'fingerprint',
    'schemaVersion',
  ]),
  'enterprise.cost_ledger_revised': spec(
    'cost_ledger',
    ['revisionId', 'generation', 'dataMode', 'boundaryRevisionId', 'lineCount'],
    false,
    true,
  ),
  'enterprise.cost_input_snapshot_captured': spec(
    'cost_ledger',
    ['ledgerRevisionId', 'snapshotHash', 'dataMode'],
    false,
    true,
  ),
  'enterprise.support_policy_revised': spec(
    'support_policy',
    ['revisionId', 'generation', 'dataMode', 'boundaryRevisionId'],
    false,
    true,
  ),
  'enterprise.support_charge_recorded': spec(
    'support_charge',
    [
      'calculationId',
      'policyRevisionId',
      'sourceLedgerRevisionId',
      'lineRevisionId',
      'dataMode',
      'formulaVersion',
    ],
    false,
    true,
  ),
  'enterprise.baseline_mapping_revised': spec(
    'baseline_mapping',
    ['baselineId', 'projectId', 'revisionId', 'generation'],
    false,
    true,
  ),
  'enterprise.resource_pool_revised': revisionSpec('resource_pool'),
  'enterprise.resource_usage_revised': revisionSpec('resource_usage'),
  'enterprise.resource_allocation_revised': revisionSpec('resource_allocation'),
  'enterprise.commercial_contract_revised': revisionSpec('commercial_contract'),
  'enterprise.capital_plan_revised': revisionSpec('capital_plan'),
  'enterprise.portfolio_revised': revisionSpec('portfolio'),
  'enterprise.evidence.source_created': evidenceSpec(),
  'enterprise.evidence.recorded': evidenceSpec(),
  'enterprise.evidence.retention_revised': revisionSpec('evidence_retention'),
  'enterprise.evidence.raw_expired': spec(
    'evidence_raw_blob',
    ['revisionId', 'dataMode', 'captureCount'],
    false,
    true,
  ),
  'enterprise.evidence.source_revised': evidenceSpec(),
  'enterprise.evidence.state_changed': evidenceSpec(),
  'enterprise.evidence.rights_reviewed': evidenceSpec(),
  'enterprise.evidence.applicability_recorded': evidenceSpec(),
  'enterprise.portfolio_evaluated': spec('portfolio_evaluation', [
    'runId',
    'inputHash',
    'resultHash',
    'schemaVersion',
    'restrictionCodes',
  ]),
  'enterprise.portfolio_decided': spec('portfolio_decision', [
    'evaluationRunId',
    'recordId',
    'fingerprint',
  ]),
  'enterprise.portfolio_budget_reserved': spec('portfolio_budget_link', [
    'authorizationId',
    'linkId',
    'allocationId',
  ]),
  'enterprise.portfolio_budget_released': spec('portfolio_budget_link', [
    'authorizationId',
    'linkId',
    'allocationId',
  ]),
  'enterprise.decision_case.created': spec(
    'decision_case',
    ['revisionId', 'generation', 'dataMode'],
    false,
    true,
  ),
  'enterprise.decision_case.revised': spec(
    'decision_case',
    ['revisionId', 'generation', 'dataMode'],
    true,
    true,
  ),
  'enterprise.service.created': spec(
    'enterprise_service',
    ['revisionId', 'generation', 'dataMode'],
    false,
    true,
  ),
  'enterprise.organizational_unit.registered': spec('enterprise_organizational_unit', ['dataMode']),
  'enterprise.service.revised': spec('enterprise_service', ['fields', 'generation'], true, true),
  'enterprise.decision_evaluated': spec('decision_evaluation', [
    'runId',
    'inputHash',
    'resultHash',
    'schemaVersion',
    'restrictionCodes',
  ]),
  'enterprise.decision_recorded': spec('decision_record', [
    'evaluationRunId',
    'alternativeId',
    'recordId',
  ]),
  'enterprise.portfolio_authorized': spec('portfolio_authorization', [
    'evaluationRunId',
    'authorizationId',
    'fingerprint',
  ]),
  'enterprise.portfolio_budget_linked': spec('portfolio_budget_link', [
    'authorizationId',
    'baselineId',
    'linkId',
    'periodMappingRevisionId',
  ]),
  'enterprise.revenue_import_previewed': spec('revenue_import', [
    'importId',
    'rows',
    'errors',
    'sourceHash',
  ]),
  'enterprise.revenue_import_confirmed': spec(
    'revenue_import',
    ['importId', 'datasetRevisionId', 'validationHash', 'generation'],
    false,
    true,
  ),
  'enterprise.revenue_import_replaced': spec(
    'revenue_import',
    ['previousDatasetRevisionId', 'datasetRevisionId', 'generation'],
    true,
    true,
  ),
  'enterprise.review_export_shared': spec('enterprise_review_share', [
    'shareId',
    'exportId',
    'eventId',
    'fingerprint',
  ]),
  'enterprise.review_export_share_revoked': spec('enterprise_review_share', [
    'shareId',
    'exportId',
    'eventId',
    'fingerprint',
  ]),
  'enterprise.evaluation_exported': spec('enterprise_evaluation', [
    'runId',
    'format',
    'projectionPolicyVersion',
    'fingerprint',
  ]),
  'enterprise.contract_consumption_revised': spec(
    'contract_consumption',
    ['contractRevisionId', 'consumptionRevisionId', 'generation'],
    false,
    true,
  ),
  'model_performance.mapping_approved': spec('model_alias', [
    'sourceId',
    'candidateId',
    'modelRevisionId',
    'previousAliasId',
  ]),
  'model_performance.published': spec('model_performance_publication', [
    'sourceId',
    'runId',
    'snapshotId',
    'candidates',
  ]),
  'model_performance.withdrawn': spec('model_performance_publication', [
    'sourceId',
    'replacementPublicationId',
    'movedHead',
  ]),
  'organization.created': spec('organization', ['kind']),
  'organization.renamed': spec('organization'),
  'invitation.created': spec('invitation', ['roles']),
  'invitation.revoked': spec('invitation'),
  'invitation.accepted': spec('invitation', ['userId', 'roles']),
  'invitation.declined': spec('invitation'),
  'membership.roles_changed': spec('membership', ['userId', 'rolesBefore', 'rolesAfter', 'cause']),
  'membership.removed': spec('membership', ['userId', 'selfRemoval']),
  'platform_role.granted': spec('user', ['role', 'source']),
  'platform_role.revoked': spec('user', ['role', 'source']),
  'user.deleted': spec('user', ['source']),
  'reference_release.loaded': spec('reference_release', ['contentHash', 'source']),
  'project.created': spec('project'),
  'project.updated': spec('project', ['fields']),
  'project.archived': spec('project'),
  'project.restored': spec('project'),
  'scenario.created': spec('scenario', ['source'], false, true),
  'scenario.renamed': spec('scenario'),
  'scenario.forked': spec('scenario', ['sourceScenarioId', 'purpose'], true, true),
  'scenario.archived': spec('scenario', [], true),
  'scenario.restored': spec('scenario', [], true),
  'scenarios.imported': spec('project', ['created', 'duplicates', 'invalid']),
  'budget_baseline.approved': spec(
    'budget_baseline',
    ['runId', 'calculationKey', 'resultHash', 'previousBaselineId'],
    true,
    true,
  ),
  'budget_baseline.superseded': spec('budget_baseline', ['supersededBy'], true, true),
  'budget_baseline.withdrawn': spec('budget_baseline', [], true),
  'comparison.created': spec('comparison', ['kind', 'baselineRunId', 'runIds', 'resultHash']),
  'public_link.issued': spec('public_link', [], false, true),
  'public_link.revoked': spec('public_link', ['byAdmin'], true),
  'catalog_evidence.downloaded': spec('evidence', ['byteLength']),
  'catalog.change_set_created': spec('catalog_change_set', [
    'revisionNumber',
    'changes',
    'candidates',
  ]),
  'catalog.change_set_updated': spec('catalog_change_set', [
    'revisionNumber',
    'changes',
    'candidates',
  ]),
  'catalog.validated': spec('catalog_change_set', ['revisionNumber', 'blocking', 'warnings']),
  'catalog.submitted': spec('catalog_change_set', ['revisionNumber']),
  'catalog.approved': spec('catalog_change_set', [
    'revisionNumber',
    'approvalId',
    'acknowledgedWarnings',
  ]),
  'catalog.rejected': spec('catalog_change_set', ['revisionNumber', 'reason']),
  'catalog.published': spec('catalog_change_set', ['releaseId', 'previousReleaseId', 'items']),
  'catalog.withdrawn': spec('reference_release', [
    'releaseId',
    'replacementReleaseId',
    'reason',
    'movedHead',
  ]),
  'reference_file.imported': spec('ingestion_run', [
    'sourceId',
    'candidates',
    'blocking',
    'warnings',
  ]),
  'ingestion.completed': spec('ingestion_run', ['sourceId', 'pages', 'records']),
  'ingestion.partial': spec('ingestion_run', ['sourceId', 'pages', 'records', 'errorCode']),
  'ingestion.failed': spec('ingestion_run', ['sourceId', 'pages', 'records', 'errorCode']),
  'ingestion.resumed': spec('ingestion_run', ['sourceId', 'pages']),
  'fx.revisions_created': spec('ingestion_run', ['sourceId', 'created']),
  'fx.manual_created': spec('fx_revision', ['revisionId', 'rate', 'asOf']),
  'fx.policy_changed': spec('organization', ['previousRevisionId', 'revisionId', 'generation']),
  'billing.import_created': spec('billing_import', ['rows', 'errors', 'fileHash']),
  'billing.import_confirmed': spec('billing_import', [
    'completeness',
    'rows',
    'ranges',
    'replacedImportIds',
  ]),
  'billing.import_rejected': spec('billing_import', ['rows']),
  'billing.connection_created': spec('billing_connection', [
    'alias',
    'provider',
    'externalAccountId',
  ]),
  'billing.sync_completed': spec('billing_import', ['connectionId', 'recordKind', 'pages', 'rows']),
  'billing.connection_changed': spec('billing_connection', [
    'enabled',
    'allowedDimensions',
    'version',
  ]),
  'billing.mapping_created': spec('billing_mapping', [
    'provider',
    'externalAccountId',
    'dimensionType',
    'dimensionId',
    'projectId',
    'validFrom',
    'validUntil',
    'version',
    'closedMappingId',
  ]),
  'actuals.periods_created': spec('actual_period_mapping', [
    'projectId',
    'baselineId',
    'periods',
    'contentHash',
  ]),
} as const satisfies Readonly<Record<string, AuditActionSpecification>>

export type AuditAction = keyof typeof AUDIT_ACTION_SPECS
export const AUDIT_ACTIONS: readonly AuditAction[] = Object.freeze(
  Object.keys(AUDIT_ACTION_SPECS) as AuditAction[],
)

const uuid = (value: unknown): boolean =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
const hash = (value: unknown): boolean => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const count = (value: unknown): boolean =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const generation = (value: unknown): boolean => count(value) && (value as number) >= 1
const token = (value: unknown): boolean =>
  typeof value === 'string' && /^[A-Za-z][A-Za-z0-9._:-]{0,79}$/.test(value)
const fields = (value: unknown): boolean =>
  Array.isArray(value) &&
  value.length <= 100 &&
  value.every(
    (item) =>
      typeof item === 'string' &&
      [
        'name',
        'purpose',
        'ownerRole',
        'consumerScope',
        'organizationalUnitId',
        'effectivePeriod',
        'lifecycleState',
        'outcomeDefinitionRevisionIds',
        'requirementRevisionId',
        'ownerRoleId',
        'projectWorkloadRevisionIds',
        'operatingModelRevisionId',
        'outcomeDefinitionRevisionId',
        'serviceWorkloadBindingRevisionIds',
        'commercialPlanRevisionId',
        'evidenceRefs',
      ].includes(item),
  )
const codes = (value: unknown): boolean =>
  Array.isArray(value) &&
  value.length <= 100 &&
  value.every((item) => typeof item === 'string' && /^[A-Z][A-Z0-9_]{0,79}$/.test(item))
const reasonCode = (value: unknown): boolean =>
  typeof value === 'string' && /^[A-Z][A-Z0-9_]{0,99}$/.test(value)
const revisionDetails = {
  revisionId: uuid,
  generation,
  dataMode: (value: unknown) => value === 'demo' || value === 'customer',
}
const evidenceDetails = {
  ...revisionDetails,
  dataMode: (value: unknown) => value === 'public' || value === 'demo' || value === 'customer',
  reasonCode,
}
const providerDetails = {
  dataMode: revisionDetails.dataMode,
  channel: (value: unknown) =>
    ['none', 'public_assessment', 'technical_measurement'].includes(value as string),
  syntheticDependency: (value: unknown) => typeof value === 'boolean',
  reasonCode,
}
const evaluationDetails = {
  runId: uuid,
  inputHash: hash,
  resultHash: hash,
  schemaVersion: generation,
  restrictionCodes: codes,
}
const reservationDetails = { authorizationId: uuid, linkId: uuid, allocationId: uuid }
const workloadRegistrationDetails = {
  projectId: uuid,
  projectWorkloadId: uuid,
  scenarioRevisionId: uuid,
  revisionId: uuid,
  dataMode: revisionDetails.dataMode,
}

const nullableUuid = (value: unknown) => value === null || uuid(value)
const nullableHash = (value: unknown) => value === null || hash(value)
const measurementKind = (value: unknown) =>
  ['outcome', 'quality', 'labor', 'revenue_dataset'].includes(value as string)
const observationKind = (value: unknown) =>
  [
    'value_claim',
    'review_condition',
    'review_signal',
    'customer_segment',
    'commercial_plan',
    'revenue_dataset',
  ].includes(value as string)
const observationDetails = {
  revisionId: nullableUuid,
  generation,
  recordKind: measurementKind,
  sourceHash: nullableHash,
}

const ENTERPRISE_AUDIT_DETAILS = {
  'enterprise.execution_plan_changed': {
    revisionId: uuid,
    generation: count,
    state: (v: unknown) =>
      [
        'planned',
        'in_progress',
        'applied',
        'observing',
        'completed',
        'failed',
        'cancelled',
        'rolled_back',
      ].includes(String(v)),
  },
  'enterprise.review_request_changed': {
    revisionId: uuid,
    generation: count,
    state: (v: unknown) =>
      [
        'draft',
        'submitted',
        'changes_requested',
        'reviewed',
        'rejected',
        'withdrawn',
        'superseded',
      ].includes(String(v)),
  },
  'enterprise.work_item_managed': {
    revisionId: uuid,
    generation: count,
    commandKind: (v: unknown) => ['assign', 'state', 'due', 'defer'].includes(String(v)),
  },
  'enterprise.work_signal_changed': {
    revisionId: uuid,
    generation: count,
    occurrence: count,
    transition: (v: unknown) =>
      ['create', 'merge', 'clear', 'resume', 'suppressed', 'undetermined', 'defer'].includes(
        String(v),
      ),
    notify: (v: unknown) => typeof v === 'boolean',
  },
  'enterprise.followup_comparison_recorded': {
    evaluationRunId: uuid,
    fingerprint: hash,
    syntheticDependency: (v: unknown) => v === true,
  },
  'enterprise.application_coverage_recorded': {
    executionObservationRevisionId: uuid,
    sourceFactRevisionId: uuid,
    syntheticDependency: (v: unknown) => v === true,
  },
  'enterprise.value_attribution_recorded': {
    comparisonId: uuid,
    valueClaimRevisionId: uuid,
    syntheticDependency: (v: unknown) => v === true,
  },
  'enterprise.decision_monitor_registered': {
    conditionRevisionId: uuid,
    policyHash: hash,
    syntheticDependency: (v: unknown) => v === true,
  },
  'enterprise.quality_binding_registered': {},
  'enterprise.payment_classification_recorded': {
    evaluationRunId: uuid,
    fingerprint: hash,
    lineCount: count,
  },
  'enterprise.quality_binding_withdrawn': {},
  'enterprise.analysis_model_fixed': {
    dataMode: revisionDetails.dataMode,
    modelPolicy: (value: unknown) =>
      value === 'decision-analysis-model/1' ||
      value === 'decision-analysis-model/2' ||
      value === 'decision-analysis-model/3',
    temporalPolicy: (value: unknown) => value === 'snapshot_reference',
  },
  'enterprise.analysis_job_requested': {
    dataMode: revisionDetails.dataMode,
    generation: count,
    statusCode: reasonCode,
  },
  'enterprise.analysis_job_transitioned': {
    dataMode: revisionDetails.dataMode,
    generation: count,
    statusCode: reasonCode,
  },
  'enterprise.feed_sync_requested': {
    dataMode: revisionDetails.dataMode,
    generation: count,
    statusCode: reasonCode,
  },
  'enterprise.feed_sync_transitioned': {
    dataMode: revisionDetails.dataMode,
    generation: count,
    statusCode: reasonCode,
  },
  'enterprise.feed_mapping_revised': {
    dataMode: revisionDetails.dataMode,
    revisionId: revisionDetails.revisionId,
    generation: revisionDetails.generation,
  },
  'enterprise.fact_batch_recorded': {
    dataMode: revisionDetails.dataMode,
    acceptedCount: count,
    duplicateCount: count,
    rejectedCount: count,
    statusCode: reasonCode,
  },
  'provider.offering.created': providerDetails,
  'provider.offering.revised': providerDetails,
  'provider.price.recorded': providerDetails,
  'provider.applicability.recorded': providerDetails,
  'provider.input.frozen': providerDetails,
  'enterprise.customer_review_materials_revised': {
    logicalCommandId: uuid,
    reviewRevisionId: uuid,
    materialManifestHash: hash,
    generation,
    relationship: (v: unknown) => v === 'audit_only',
    syntheticDependency: (v: unknown) => typeof v === 'boolean',
  },
  'enterprise.customer_review_evaluated': {
    logicalCommandId: uuid,
    reviewId: uuid,
    reviewRevisionId: uuid,
    materialRevisionId: uuid,
    materialManifestHash: hash,
    runId: uuid,
    inputHash: hash,
    resultHash: hash,
    engineVersion: (v: unknown) => ['tca-1.0.0', 'enterprise-economic-1.0.0'].includes(String(v)),
    syntheticDependency: (v: unknown) => typeof v === 'boolean',
  },
  'enterprise.billing_demo_admitted': {
    revisionId: uuid,
    dataMode: (v: unknown) => v === 'demo',
    sourceHash: hash,
  },
  'enterprise.billing_scope_mapping_revised': { ...revisionDetails, serviceId: uuid },
  'enterprise.customer_review_created': {
    fixtureRevisionId: (value: unknown) =>
      typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(value),
    relationship: (value: unknown) => value === 'audit_only',
    dataMode: (value: unknown) => value === 'customer',
    status: (value: unknown) => value === 'connection_deferred',
    logicalCommandId: uuid,
  },
  'enterprise.project_workload_registered': workloadRegistrationDetails,
  'enterprise.workload_binding_revised': { ...workloadRegistrationDetails, generation },
  'enterprise.workload_split_policy_revised': { ...workloadRegistrationDetails, generation },
  'enterprise.outcome_definition_revised': { ...revisionDetails, serviceId: uuid },
  'enterprise.requirement_revised': { ...revisionDetails, serviceId: uuid },
  'enterprise.operating_model_revised': { ...revisionDetails, serviceId: uuid },
  'enterprise.demand_policy_revised': { ...revisionDetails, serviceId: uuid },
  'enterprise.redeployment_plan_revised': { ...revisionDetails, serviceId: uuid },
  'enterprise.redeployment_event_recorded': {
    ...revisionDetails,
    serviceId: uuid,
    eventId: uuid,
    stage: (value: unknown) =>
      ['planned', 'assignment_confirmed', 'executed', 'observed'].includes(value as string),
  },
  'enterprise.measurement.previewed': { ...observationDetails, generation: count },
  'enterprise.measurement.validated': observationDetails,
  'enterprise.measurement.rejected': observationDetails,
  'enterprise.measurement.confirmed': { ...observationDetails, revisionId: uuid },
  'enterprise.measurement.replaced': { ...observationDetails, revisionId: uuid },
  'enterprise.observation.revised': {
    ...observationDetails,
    revisionId: uuid,
    recordKind: observationKind,
  },
  'enterprise.observation.evaluated': {
    ...observationDetails,
    revisionId: uuid,
    recordKind: (value: unknown) => value === 'economic_evaluation',
  },
  'enterprise.tca_evaluated': {
    runId: uuid,
    inputHash: hash,
    resultHash: hash,
    fingerprint: hash,
    schemaVersion: (value: unknown) => value === 3,
  },
  'enterprise.cost_ledger_revised': {
    ...revisionDetails,
    boundaryRevisionId: uuid,
    lineCount: count,
  },
  'enterprise.cost_input_snapshot_captured': {
    ledgerRevisionId: uuid,
    snapshotHash: hash,
    dataMode: revisionDetails.dataMode,
  },
  'enterprise.support_policy_revised': { ...revisionDetails, boundaryRevisionId: uuid },
  'enterprise.support_charge_recorded': {
    calculationId: uuid,
    policyRevisionId: uuid,
    sourceLedgerRevisionId: uuid,
    lineRevisionId: uuid,
    dataMode: revisionDetails.dataMode,
    formulaVersion: (value: unknown) => value === 'support-charge/1',
  },
  'enterprise.baseline_mapping_revised': {
    baselineId: uuid,
    projectId: uuid,
    revisionId: uuid,
    generation,
  },
  'enterprise.resource_pool_revised': revisionDetails,
  'enterprise.resource_usage_revised': revisionDetails,
  'enterprise.resource_allocation_revised': revisionDetails,
  'enterprise.commercial_contract_revised': revisionDetails,
  'enterprise.capital_plan_revised': revisionDetails,
  'enterprise.portfolio_revised': revisionDetails,
  'enterprise.evidence.source_created': evidenceDetails,
  'enterprise.evidence.recorded': evidenceDetails,
  'enterprise.evidence.retention_revised': revisionDetails,
  'enterprise.evidence.raw_expired': {
    revisionId: uuid,
    dataMode: (value: unknown) => value === 'demo',
    captureCount: generation,
  },
  'enterprise.evidence.source_revised': evidenceDetails,
  'enterprise.evidence.state_changed': evidenceDetails,
  'enterprise.evidence.rights_reviewed': evidenceDetails,
  'enterprise.evidence.applicability_recorded': evidenceDetails,
  'enterprise.portfolio_evaluated': evaluationDetails,
  'enterprise.portfolio_decided': { evaluationRunId: uuid, recordId: uuid, fingerprint: hash },
  'enterprise.portfolio_budget_reserved': reservationDetails,
  'enterprise.portfolio_budget_released': reservationDetails,
  'enterprise.decision_case.created': {
    revisionId: uuid,
    generation,
    dataMode: (value: unknown) => value === 'demo' || value === 'customer',
  },
  'enterprise.decision_case.revised': {
    revisionId: uuid,
    generation,
    dataMode: (value: unknown) => value === 'demo' || value === 'customer',
  },
  'enterprise.service.created': {
    revisionId: uuid,
    generation,
    dataMode: (value: unknown) => value === 'demo' || value === 'customer',
  },
  'enterprise.service.revised': { fields, generation },
  'enterprise.organizational_unit.registered': {
    dataMode: (value: unknown) => value === 'demo' || value === 'customer',
  },
  'enterprise.decision_evaluated': {
    runId: uuid,
    inputHash: hash,
    resultHash: hash,
    schemaVersion: generation,
    restrictionCodes: codes,
  },
  'enterprise.decision_recorded': {
    evaluationRunId: uuid,
    alternativeId: (value: unknown) => value === null || uuid(value),
    recordId: uuid,
  },
  'enterprise.portfolio_authorized': {
    evaluationRunId: uuid,
    authorizationId: uuid,
    fingerprint: hash,
  },
  'enterprise.portfolio_budget_linked': {
    authorizationId: uuid,
    baselineId: uuid,
    linkId: uuid,
    periodMappingRevisionId: (value: unknown) => value === null || uuid(value),
  },
  'enterprise.revenue_import_previewed': {
    importId: uuid,
    rows: count,
    errors: count,
    sourceHash: hash,
  },
  'enterprise.revenue_import_confirmed': {
    importId: uuid,
    datasetRevisionId: uuid,
    validationHash: hash,
    generation,
  },
  'enterprise.revenue_import_replaced': {
    previousDatasetRevisionId: uuid,
    datasetRevisionId: uuid,
    generation,
  },
  'enterprise.review_export_shared': {
    shareId: uuid,
    exportId: uuid,
    eventId: uuid,
    fingerprint: hash,
  },
  'enterprise.review_export_share_revoked': {
    shareId: uuid,
    exportId: uuid,
    eventId: uuid,
    fingerprint: hash,
  },
  'enterprise.evaluation_exported': {
    runId: uuid,
    format: (value: unknown) => ['json', 'csv', 'pdf'].includes(value as string),
    projectionPolicyVersion: token,
    fingerprint: hash,
  },
  'enterprise.contract_consumption_revised': {
    contractRevisionId: uuid,
    consumptionRevisionId: uuid,
    generation,
  },
} as const satisfies Readonly<
  Record<
    Extract<AuditAction, `enterprise.${string}` | `provider.${string}`>,
    Readonly<Record<string, (value: unknown) => boolean>>
  >
>

/** 전사 감사 대상과 개정은 UUID이며 사유는 본문 대신 서버가 정한 코드입니다. */
export function isValidEnterpriseAuditReferences(
  action: AuditAction,
  input: {
    readonly targetId: string
    readonly beforeRevisionId?: string | null
    readonly afterRevisionId?: string | null
    readonly reason?: string | null
  },
): boolean {
  if (!action.startsWith('enterprise.') && !action.startsWith('provider.')) return true
  const specification = AUDIT_ACTION_SPECS[action]
  const before = input.beforeRevisionId ?? null
  const after = input.afterRevisionId ?? null
  if (
    action === 'enterprise.decision_monitor_registered' &&
    (after !== input.targetId || before !== null)
  )
    return false
  return (
    uuid(input.targetId) &&
    (specification.beforeRevision ? uuid(before) : before === null || uuid(before)) &&
    (specification.afterRevision ? uuid(after) : after === null || uuid(after)) &&
    (input.reason === undefined ||
      input.reason === null ||
      (typeof input.reason === 'string' && /^[A-Z][A-Z0-9_]{0,79}$/.test(input.reason)))
  )
}

/** 전사 감사의 서버 생성 ID·수치·열거형만 허용하며 객체와 임의 원문을 거부합니다. */
export function isValidEnterpriseAuditDetails(action: AuditAction, details: unknown): boolean {
  if (!action.startsWith('enterprise.') && !action.startsWith('provider.')) return true
  const validators = ENTERPRISE_AUDIT_DETAILS[action as keyof typeof ENTERPRISE_AUDIT_DETAILS]
  if (
    validators === undefined ||
    details === null ||
    typeof details !== 'object' ||
    Array.isArray(details)
  )
    return false
  const entries = Object.entries(validators)
  const record = details as Readonly<Record<string, unknown>>
  return (
    Object.keys(record).length === entries.length &&
    entries.every(([key, validate]) => Object.hasOwn(record, key) && validate(record[key]))
  )
}
