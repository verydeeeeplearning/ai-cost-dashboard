import { describe, expect, it } from 'vitest'
import { AUDIT_ACTION_SPECS } from '@/domain/platform/audit/audit-action'

const expected: Readonly<Record<string, { target: string; details: readonly string[] }>> = {
  'enterprise.followup_comparison_recorded': {
    target: 'enterprise_followup_comparison',
    details: ['evaluationRunId', 'fingerprint', 'syntheticDependency'],
  },
  'enterprise.application_coverage_recorded': {
    target: 'enterprise_application_coverage',
    details: ['executionObservationRevisionId', 'sourceFactRevisionId', 'syntheticDependency'],
  },
  'enterprise.value_attribution_recorded': {
    target: 'enterprise_value_attribution',
    details: ['comparisonId', 'valueClaimRevisionId', 'syntheticDependency'],
  },
  'enterprise.decision_monitor_registered': {
    target: 'enterprise_decision_monitor',
    details: ['conditionRevisionId', 'policyHash', 'syntheticDependency'],
  },
  'enterprise.execution_plan_changed': {
    target: 'enterprise_execution_plan',
    details: ['revisionId', 'generation', 'state'],
  },
  'enterprise.review_request_changed': {
    target: 'enterprise_review_request',
    details: ['revisionId', 'generation', 'state'],
  },
  'enterprise.work_item_managed': {
    target: 'enterprise_work_item',
    details: ['revisionId', 'generation', 'commandKind'],
  },
  'enterprise.work_signal_changed': {
    target: 'enterprise_work_item',
    details: ['revisionId', 'generation', 'occurrence', 'transition', 'notify'],
  },
  'enterprise.quality_binding_registered': { target: 'enterprise_quality_binding', details: [] },
  'enterprise.payment_classification_recorded': {
    target: 'enterprise_payment_classification',
    details: ['evaluationRunId', 'fingerprint', 'lineCount'],
  },
  'enterprise.quality_binding_withdrawn': { target: 'enterprise_quality_binding', details: [] },
  'enterprise.analysis_model_fixed': {
    target: 'enterprise_analysis_model',
    details: ['dataMode', 'modelPolicy', 'temporalPolicy'],
  },
  'enterprise.cost_input_snapshot_captured': {
    target: 'cost_ledger',
    details: ['ledgerRevisionId', 'snapshotHash', 'dataMode'],
  },
  'enterprise.analysis_job_requested': {
    target: 'enterprise_analysis_job',
    details: ['dataMode', 'generation', 'statusCode'],
  },
  'enterprise.analysis_job_transitioned': {
    target: 'enterprise_analysis_job',
    details: ['dataMode', 'generation', 'statusCode'],
  },
  'enterprise.feed_sync_requested': {
    target: 'enterprise_feed_sync_run',
    details: ['dataMode', 'generation', 'statusCode'],
  },
  'enterprise.feed_sync_transitioned': {
    target: 'enterprise_feed_sync_run',
    details: ['dataMode', 'generation', 'statusCode'],
  },
  'enterprise.feed_mapping_revised': {
    target: 'decision_feed_mapping',
    details: ['dataMode', 'revisionId', 'generation'],
  },
  'enterprise.fact_batch_recorded': {
    target: 'enterprise_fact_batch',
    details: ['dataMode', 'acceptedCount', 'duplicateCount', 'rejectedCount', 'statusCode'],
  },
  'provider.offering.created': {
    target: 'provider_offering',
    details: ['dataMode', 'channel', 'syntheticDependency', 'reasonCode'],
  },
  'provider.offering.revised': {
    target: 'provider_offering',
    details: ['dataMode', 'channel', 'syntheticDependency', 'reasonCode'],
  },
  'provider.price.recorded': {
    target: 'provider_offering',
    details: ['dataMode', 'channel', 'syntheticDependency', 'reasonCode'],
  },
  'provider.applicability.recorded': {
    target: 'provider_offering',
    details: ['dataMode', 'channel', 'syntheticDependency', 'reasonCode'],
  },
  'provider.input.frozen': {
    target: 'provider_offering',
    details: ['dataMode', 'channel', 'syntheticDependency', 'reasonCode'],
  },
  'enterprise.customer_review_materials_revised': {
    target: 'enterprise_customer_review',
    details: [
      'logicalCommandId',
      'reviewRevisionId',
      'materialManifestHash',
      'generation',
      'relationship',
      'syntheticDependency',
    ],
  },
  'enterprise.customer_review_evaluated': {
    target: 'enterprise_customer_review_evaluation',
    details: [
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
  },
  'enterprise.customer_review_created': {
    target: 'enterprise_customer_review',
    details: ['fixtureRevisionId', 'relationship', 'dataMode', 'status', 'logicalCommandId'],
  },
  'enterprise.billing_demo_admitted': {
    target: 'billing_import',
    details: ['revisionId', 'dataMode', 'sourceHash'],
  },
  'enterprise.billing_scope_mapping_revised': {
    target: 'billing_scope_mapping',
    details: ['serviceId', 'revisionId', 'generation', 'dataMode'],
  },
  'enterprise.support_policy_revised': {
    target: 'support_policy',
    details: ['revisionId', 'generation', 'dataMode', 'boundaryRevisionId'],
  },
  'enterprise.support_charge_recorded': {
    target: 'support_charge',
    details: [
      'calculationId',
      'policyRevisionId',
      'sourceLedgerRevisionId',
      'lineRevisionId',
      'dataMode',
      'formulaVersion',
    ],
  },
  'enterprise.evidence.retention_revised': {
    target: 'evidence_retention',
    details: ['revisionId', 'generation', 'dataMode'],
  },
  'enterprise.evidence.raw_expired': {
    target: 'evidence_raw_blob',
    details: ['revisionId', 'dataMode', 'captureCount'],
  },
  'enterprise.review_export_shared': {
    target: 'enterprise_review_share',
    details: ['shareId', 'exportId', 'eventId', 'fingerprint'],
  },
  'enterprise.review_export_share_revoked': {
    target: 'enterprise_review_share',
    details: ['shareId', 'exportId', 'eventId', 'fingerprint'],
  },
  'enterprise.project_workload_registered': {
    target: 'project_workload',
    details: ['projectId', 'projectWorkloadId', 'scenarioRevisionId', 'revisionId', 'dataMode'],
  },
  ...Object.fromEntries(
    ['workload_binding', 'workload_split_policy'].map((target) => [
      `enterprise.${target}_revised`,
      {
        target,
        details: [
          'projectId',
          'projectWorkloadId',
          'scenarioRevisionId',
          'revisionId',
          'dataMode',
          'generation',
        ],
      },
    ]),
  ),
  ...Object.fromEntries(
    [
      ['outcome_definition', 'outcome_definition'],
      ['requirement', 'workload_requirement'],
      ['operating_model', 'operating_model'],
      ['demand_policy', 'demand_policy'],
      ['redeployment_plan', 'redeployment_plan'],
    ].map(([action, target]) => [
      `enterprise.${action}_revised`,
      { target, details: ['serviceId', 'revisionId', 'generation', 'dataMode'] },
    ]),
  ),
  'enterprise.redeployment_event_recorded': {
    target: 'redeployment_plan',
    details: ['serviceId', 'revisionId', 'generation', 'dataMode', 'eventId', 'stage'],
  },
  ...Object.fromEntries(
    ['previewed', 'validated', 'rejected', 'confirmed', 'replaced'].map((action) => [
      `enterprise.measurement.${action}`,
      {
        target: 'enterprise_observation',
        details: ['revisionId', 'generation', 'recordKind', 'sourceHash'],
      },
    ]),
  ),
  ...Object.fromEntries(
    ['revised', 'evaluated'].map((action) => [
      `enterprise.observation.${action}`,
      {
        target: 'enterprise_observation',
        details: ['revisionId', 'generation', 'recordKind', 'sourceHash'],
      },
    ]),
  ),
  'enterprise.tca_evaluated': {
    target: 'tca_evaluation',
    details: ['runId', 'inputHash', 'resultHash', 'fingerprint', 'schemaVersion'],
  },
  'enterprise.cost_ledger_revised': {
    target: 'cost_ledger',
    details: ['revisionId', 'generation', 'dataMode', 'boundaryRevisionId', 'lineCount'],
  },
  'enterprise.baseline_mapping_revised': {
    target: 'baseline_mapping',
    details: ['baselineId', 'projectId', 'revisionId', 'generation'],
  },
  'enterprise.decision_case.created': {
    target: 'decision_case',
    details: ['revisionId', 'generation', 'dataMode'],
  },
  'enterprise.decision_case.revised': {
    target: 'decision_case',
    details: ['revisionId', 'generation', 'dataMode'],
  },
  ...Object.fromEntries(
    [
      'resource_pool',
      'resource_usage',
      'resource_allocation',
      'commercial_contract',
      'capital_plan',
      'portfolio',
    ].map((target) => [
      `enterprise.${target}_revised`,
      { target, details: ['revisionId', 'generation', 'dataMode'] },
    ]),
  ),
  ...Object.fromEntries(
    [
      'source_created',
      'recorded',
      'source_revised',
      'state_changed',
      'rights_reviewed',
      'applicability_recorded',
    ].map((action) => [
      `enterprise.evidence.${action}`,
      {
        target: 'enterprise_evidence',
        details: ['revisionId', 'generation', 'dataMode', 'reasonCode'],
      },
    ]),
  ),
  'enterprise.portfolio_evaluated': {
    target: 'portfolio_evaluation',
    details: ['runId', 'inputHash', 'resultHash', 'schemaVersion', 'restrictionCodes'],
  },
  'enterprise.portfolio_decided': {
    target: 'portfolio_decision',
    details: ['evaluationRunId', 'recordId', 'fingerprint'],
  },
  'enterprise.portfolio_budget_reserved': {
    target: 'portfolio_budget_link',
    details: ['authorizationId', 'linkId', 'allocationId'],
  },
  'enterprise.portfolio_budget_released': {
    target: 'portfolio_budget_link',
    details: ['authorizationId', 'linkId', 'allocationId'],
  },
  'enterprise.service.created': {
    target: 'enterprise_service',
    details: ['revisionId', 'generation', 'dataMode'],
  },
  'enterprise.service.revised': { target: 'enterprise_service', details: ['fields', 'generation'] },
  'enterprise.organizational_unit.registered': {
    target: 'enterprise_organizational_unit',
    details: ['dataMode'],
  },
  'enterprise.decision_evaluated': {
    target: 'decision_evaluation',
    details: ['runId', 'inputHash', 'resultHash', 'schemaVersion', 'restrictionCodes'],
  },
  'enterprise.decision_recorded': {
    target: 'decision_record',
    details: ['evaluationRunId', 'alternativeId', 'recordId'],
  },
  'enterprise.portfolio_authorized': {
    target: 'portfolio_authorization',
    details: ['evaluationRunId', 'authorizationId', 'fingerprint'],
  },
  'enterprise.portfolio_budget_linked': {
    target: 'portfolio_budget_link',
    details: ['authorizationId', 'baselineId', 'linkId', 'periodMappingRevisionId'],
  },
  'enterprise.revenue_import_previewed': {
    target: 'revenue_import',
    details: ['importId', 'rows', 'errors', 'sourceHash'],
  },
  'enterprise.revenue_import_confirmed': {
    target: 'revenue_import',
    details: ['importId', 'datasetRevisionId', 'validationHash', 'generation'],
  },
  'enterprise.revenue_import_replaced': {
    target: 'revenue_import',
    details: ['previousDatasetRevisionId', 'datasetRevisionId', 'generation'],
  },
  'enterprise.evaluation_exported': {
    target: 'enterprise_evaluation',
    details: ['runId', 'format', 'projectionPolicyVersion', 'fingerprint'],
  },
  'enterprise.contract_consumption_revised': {
    target: 'contract_consumption',
    details: ['contractRevisionId', 'consumptionRevisionId', 'generation'],
  },
  'model_performance.mapping_approved': {
    target: 'model_alias',
    details: ['sourceId', 'candidateId', 'modelRevisionId', 'previousAliasId'],
  },
  'model_performance.published': {
    target: 'model_performance_publication',
    details: ['sourceId', 'runId', 'snapshotId', 'candidates'],
  },
  'model_performance.withdrawn': {
    target: 'model_performance_publication',
    details: ['sourceId', 'replacementPublicationId', 'movedHead'],
  },
  'organization.created': { target: 'organization', details: ['kind'] },
  'organization.renamed': { target: 'organization', details: [] },
  'invitation.created': { target: 'invitation', details: ['roles'] },
  'invitation.revoked': { target: 'invitation', details: [] },
  'invitation.accepted': { target: 'invitation', details: ['userId', 'roles'] },
  'invitation.declined': { target: 'invitation', details: [] },
  'membership.roles_changed': {
    target: 'membership',
    details: ['userId', 'rolesBefore', 'rolesAfter', 'cause'],
  },
  'membership.removed': { target: 'membership', details: ['userId', 'selfRemoval'] },
  'platform_role.granted': { target: 'user', details: ['role', 'source'] },
  'platform_role.revoked': { target: 'user', details: ['role', 'source'] },
  'user.deleted': { target: 'user', details: ['source'] },
  'reference_release.loaded': { target: 'reference_release', details: ['contentHash', 'source'] },
  'project.created': { target: 'project', details: [] },
  'project.updated': { target: 'project', details: ['fields'] },
  'project.archived': { target: 'project', details: [] },
  'project.restored': { target: 'project', details: [] },
  'scenario.created': { target: 'scenario', details: ['source'] },
  'scenario.renamed': { target: 'scenario', details: [] },
  'scenario.forked': { target: 'scenario', details: ['sourceScenarioId', 'purpose'] },
  'scenario.archived': { target: 'scenario', details: [] },
  'scenario.restored': { target: 'scenario', details: [] },
  'scenarios.imported': { target: 'project', details: ['created', 'duplicates', 'invalid'] },
  'budget_baseline.approved': {
    target: 'budget_baseline',
    details: ['runId', 'calculationKey', 'resultHash', 'previousBaselineId'],
  },
  'budget_baseline.superseded': { target: 'budget_baseline', details: ['supersededBy'] },
  'budget_baseline.withdrawn': { target: 'budget_baseline', details: [] },
  'comparison.created': {
    target: 'comparison',
    details: ['kind', 'baselineRunId', 'runIds', 'resultHash'],
  },
  'public_link.issued': { target: 'public_link', details: [] },
  'public_link.revoked': { target: 'public_link', details: ['byAdmin'] },
  'catalog_evidence.downloaded': { target: 'evidence', details: ['byteLength'] },
  'ingestion.completed': { target: 'ingestion_run', details: ['sourceId', 'pages', 'records'] },
  'ingestion.partial': {
    target: 'ingestion_run',
    details: ['sourceId', 'pages', 'records', 'errorCode'],
  },
  'ingestion.failed': {
    target: 'ingestion_run',
    details: ['sourceId', 'pages', 'records', 'errorCode'],
  },
  'ingestion.resumed': { target: 'ingestion_run', details: ['sourceId', 'pages'] },
  'fx.revisions_created': { target: 'ingestion_run', details: ['sourceId', 'created'] },
  'fx.manual_created': { target: 'fx_revision', details: ['revisionId', 'rate', 'asOf'] },
  'fx.policy_changed': {
    target: 'organization',
    details: ['previousRevisionId', 'revisionId', 'generation'],
  },
  'billing.import_created': { target: 'billing_import', details: ['rows', 'errors', 'fileHash'] },
  'billing.import_confirmed': {
    target: 'billing_import',
    details: ['completeness', 'rows', 'ranges', 'replacedImportIds'],
  },
  'billing.import_rejected': { target: 'billing_import', details: ['rows'] },
  'billing.connection_created': {
    target: 'billing_connection',
    details: ['alias', 'provider', 'externalAccountId'],
  },
  'billing.sync_completed': {
    target: 'billing_import',
    details: ['connectionId', 'recordKind', 'pages', 'rows'],
  },
  'billing.connection_changed': {
    target: 'billing_connection',
    details: ['enabled', 'allowedDimensions', 'version'],
  },
  'billing.mapping_created': {
    target: 'billing_mapping',
    details: [
      'provider',
      'externalAccountId',
      'dimensionType',
      'dimensionId',
      'projectId',
      'validFrom',
      'validUntil',
      'version',
      'closedMappingId',
    ],
  },
  'actuals.periods_created': {
    target: 'actual_period_mapping',
    details: ['projectId', 'baselineId', 'periods', 'contentHash'],
  },
  'catalog.change_set_created': {
    target: 'catalog_change_set',
    details: ['revisionNumber', 'changes', 'candidates'],
  },
  'catalog.change_set_updated': {
    target: 'catalog_change_set',
    details: ['revisionNumber', 'changes', 'candidates'],
  },
  'catalog.validated': {
    target: 'catalog_change_set',
    details: ['revisionNumber', 'blocking', 'warnings'],
  },
  'catalog.submitted': { target: 'catalog_change_set', details: ['revisionNumber'] },
  'catalog.approved': {
    target: 'catalog_change_set',
    details: ['revisionNumber', 'approvalId', 'acknowledgedWarnings'],
  },
  'catalog.rejected': { target: 'catalog_change_set', details: ['revisionNumber', 'reason'] },
  'catalog.published': {
    target: 'catalog_change_set',
    details: ['releaseId', 'previousReleaseId', 'items'],
  },
  'catalog.withdrawn': {
    target: 'reference_release',
    details: ['releaseId', 'replacementReleaseId', 'reason', 'movedHead'],
  },
  'reference_file.imported': {
    target: 'ingestion_run',
    details: ['sourceId', 'candidates', 'blocking', 'warnings'],
  },
}

const revisions: Readonly<Record<string, readonly [boolean, boolean]>> = {
  'enterprise.decision_monitor_registered': [false, true],
  'enterprise.followup_comparison_recorded': [false, true],
  'enterprise.application_coverage_recorded': [false, true],
  'enterprise.value_attribution_recorded': [false, true],
  'enterprise.execution_plan_changed': [false, true],
  'enterprise.review_request_changed': [false, true],
  'enterprise.work_item_managed': [true, true],
  'enterprise.work_signal_changed': [false, true],
  'enterprise.quality_binding_registered': [false, true],
  'enterprise.payment_classification_recorded': [false, true],
  'enterprise.quality_binding_withdrawn': [true, true],
  'provider.offering.created': [false, true],
  'provider.offering.revised': [false, true],
  'provider.price.recorded': [false, true],
  'provider.applicability.recorded': [false, true],
  'provider.input.frozen': [false, true],
  'enterprise.customer_review_materials_revised': [true, true],
  'enterprise.customer_review_evaluated': [false, true],
  'enterprise.customer_review_created': [false, true],
  'enterprise.billing_demo_admitted': [false, true],
  'enterprise.billing_scope_mapping_revised': [false, true],
  'enterprise.support_policy_revised': [false, true],
  'enterprise.support_charge_recorded': [false, true],
  'enterprise.evidence.retention_revised': [false, true],
  'enterprise.evidence.raw_expired': [false, true],
  ...Object.fromEntries(
    [
      'project_workload_registered',
      'workload_binding_revised',
      'workload_split_policy_revised',
      'outcome_definition_revised',
      'requirement_revised',
      'operating_model_revised',
      'demand_policy_revised',
      'redeployment_plan_revised',
      'redeployment_event_recorded',
      'measurement.confirmed',
      'observation.revised',
      'observation.evaluated',
    ].map((action) => [`enterprise.${action}`, [false, true] as const]),
  ),
  'enterprise.measurement.replaced': [true, true],
  'enterprise.cost_ledger_revised': [false, true],
  'enterprise.baseline_mapping_revised': [false, true],
  'enterprise.decision_case.created': [false, true],
  'enterprise.decision_case.revised': [true, true],
  ...Object.fromEntries(
    [
      'resource_pool',
      'resource_usage',
      'resource_allocation',
      'commercial_contract',
      'capital_plan',
      'portfolio',
    ].map((target) => [`enterprise.${target}_revised`, [false, true] as const]),
  ),
  ...Object.fromEntries(
    [
      'source_created',
      'recorded',
      'source_revised',
      'state_changed',
      'rights_reviewed',
      'applicability_recorded',
    ].map((action) => [`enterprise.evidence.${action}`, [false, true] as const]),
  ),
  'enterprise.service.created': [false, true],
  'enterprise.cost_input_snapshot_captured': [false, true],
  'enterprise.service.revised': [true, true],
  'enterprise.revenue_import_confirmed': [false, true],
  'enterprise.revenue_import_replaced': [true, true],
  'enterprise.contract_consumption_revised': [false, true],
  'scenario.created': [false, true],
  'scenario.forked': [true, true],
  'scenario.archived': [true, false],
  'scenario.restored': [true, false],
  'budget_baseline.approved': [true, true],
  'budget_baseline.superseded': [true, true],
  'enterprise.analysis_model_fixed': [false, true],
  'budget_baseline.withdrawn': [true, false],
  'public_link.issued': [false, true],
  'public_link.revoked': [true, false],
}

describe('감사 동작 표', () => {
  it('계획의 모든 동작에 대상 종류와 details 항목이 정의되어 있다', () => {
    expect(Object.keys(AUDIT_ACTION_SPECS).sort()).toEqual(Object.keys(expected).sort())
    for (const [action, specification] of Object.entries(expected)) {
      expect(AUDIT_ACTION_SPECS[action as keyof typeof AUDIT_ACTION_SPECS]).toMatchObject(
        specification,
      )
    }
  })

  it('개정 ID가 필요한 동작을 계획의 표와 같이 표시한다', () => {
    for (const [action, specification] of Object.entries(AUDIT_ACTION_SPECS)) {
      const [beforeRevision, afterRevision] = revisions[action] ?? [false, false]
      expect(specification).toMatchObject({ beforeRevision, afterRevision })
    }
  })
})
