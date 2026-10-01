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

/** 감사 기록에 허용하는 동작과 필드의 단일 정의다. */
export const AUDIT_ACTION_SPECS = {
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
