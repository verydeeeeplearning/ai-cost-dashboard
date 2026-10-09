import { sql } from 'drizzle-orm'
import { providerOfferingRevisions } from './provider-offerings'
import {
  type AnyPgColumn,
  boolean,
  check,
  customType,
  foreignKey,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { organizations, users } from './identity'
import { catalogSources, referenceRevisions } from './publication'
import { sourceEvidence } from './ingestion'
import { businessServiceRevisions } from './enterprise-context'

const bytes = customType<{ data: Buffer }>({ dataType: () => 'bytea' })
const scope = () => ({
  scopeKey: text('scope_key').notNull(),
  organizationId: uuid('organization_id'),
  dataMode: text('data_mode'),
})
const scopeForeignKeys = (
  name: string,
  t: { organizationId: AnyPgColumn; createdBy?: AnyPgColumn },
) => [
  foreignKey({
    name: `fk_ee_${name}_org`,
    columns: [t.organizationId],
    foreignColumns: [organizations.id],
  }).onDelete('restrict'),
  ...(t.createdBy === undefined
    ? []
    : [
        foreignKey({
          name: `fk_ee_${name}_actor`,
          columns: [t.createdBy],
          foreignColumns: [users.id],
        }).onDelete('restrict'),
      ]),
]
const metadata = () => ({
  ...scope(),
  id: uuid('id').primaryKey(),
  entityId: uuid('entity_id').notNull(),
  revisionNo: integer('revision_no').notNull(),
  parentRevisionId: uuid('parent_revision_id'),
  schemaVersion: integer('schema_version').notNull(),
  payloadHash: text('payload_hash').notNull(),
  payload: jsonb('payload').notNull(),
  createdBy: uuid('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
})
const scopeCheck = (
  name: string,
  t: { scopeKey: unknown; organizationId: unknown; dataMode: unknown },
) =>
  check(
    name,
    sql`(${t.scopeKey}='public' and ${t.organizationId} is null and ${t.dataMode} is null) or (${t.organizationId} is not null and ${t.dataMode} is not null and ${t.dataMode} in ('demo','customer') and ${t.scopeKey}='org:'||${t.organizationId}::text||':'||${t.dataMode})`,
  )

export const enterpriseEvidenceSources = pgTable(
  'enterprise_evidence_sources',
  {
    ...scope(),
    id: uuid('id').primaryKey(),
    currentRevisionId: uuid('current_revision_id'),
    generation: integer('generation').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    createdBy: uuid('created_by').notNull(),
  },
  (t) => [
    ...scopeForeignKeys('source', t),
    uniqueIndex('ux_evidence_source_scope').on(t.scopeKey, t.id),
    scopeCheck('ck_evidence_source_scope', t),
    check(
      'ck_evidence_source_head',
      sql`${t.generation}>=0 and (${t.generation}=0)=(${t.currentRevisionId} is null) and ${t.createdAt}<=${t.updatedAt}`,
    ),
  ],
)

export const enterpriseEvidenceSourceRevisions = pgTable(
  'enterprise_evidence_source_revisions',
  {
    ...metadata(),
    sourceKind: text('source_kind').notNull(),
    catalogSourceId: uuid('catalog_source_id'),
    catalogScopeKey: text('catalog_scope_key'),
  },
  (t) => [
    ...scopeForeignKeys('source_rev', t),
    uniqueIndex('ux_evidence_source_revision_scope').on(t.scopeKey, t.id),
    uniqueIndex('ux_evidence_source_revision_parent').on(t.scopeKey, t.entityId, t.id),
    uniqueIndex('ux_evidence_source_revision_number').on(t.scopeKey, t.entityId, t.revisionNo),
    uniqueIndex('ux_evidence_source_revision_org').on(t.organizationId, t.dataMode, t.id),
    foreignKey({
      name: 'fk_evidence_source_identity',
      columns: [t.scopeKey, t.entityId],
      foreignColumns: [enterpriseEvidenceSources.scopeKey, enterpriseEvidenceSources.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_evidence_existing_catalog_source',
      columns: [t.catalogSourceId, t.catalogScopeKey],
      foreignColumns: [catalogSources.id, catalogSources.scopeKey],
    }).onDelete('restrict'),
    scopeCheck('ck_evidence_source_revision_scope', t),
    check(
      'ck_evidence_source_catalog',
      sql`(${t.catalogSourceId} is null)=(${t.catalogScopeKey} is null) and (${t.catalogScopeKey} is null or (${t.catalogScopeKey}='public' and ${t.scopeKey}='public'))`,
    ),
    check(
      'ck_evidence_source_kind',
      sql`${t.sourceKind} in ('official_price','public_benchmark','public_statistics','editorial_assessment','organization_invoice','telemetry','labor_record','commercial_contract','user_assumption','synthetic_fixture') and (${t.scopeKey}<>'public' or ${t.sourceKind} not in ('organization_invoice','telemetry','labor_record','commercial_contract'))`,
    ),
  ],
)

/** 신규 source의 권리·상태는 모두 미확인입니다. 고정 source 개정마다 별도 head를 둡니다. */
export const enterpriseEvidenceSourceControls = pgTable(
  'enterprise_evidence_source_controls',
  {
    ...scope(),
    sourceRevisionId: uuid('source_revision_id').primaryKey(),
    currentRightsRevisionId: uuid('current_rights_revision_id'),
    rightsGeneration: integer('rights_generation').notNull().default(0),
    currentStateRevisionId: uuid('current_state_revision_id'),
    stateGeneration: integer('state_generation').notNull().default(0),
    state: text('state').notNull().default('unconfirmed'),
  },
  (t) => [
    ...scopeForeignKeys('control', t),
    uniqueIndex('ux_evidence_control_scope').on(t.scopeKey, t.sourceRevisionId),
    foreignKey({
      name: 'fk_evidence_control_source',
      columns: [t.scopeKey, t.sourceRevisionId],
      foreignColumns: [
        enterpriseEvidenceSourceRevisions.scopeKey,
        enterpriseEvidenceSourceRevisions.id,
      ],
    }).onDelete('restrict'),
    scopeCheck('ck_evidence_control_scope', t),
    check(
      'ck_evidence_control_head',
      sql`${t.rightsGeneration}>=0 and ${t.stateGeneration}>=0 and (${t.rightsGeneration}=0)=(${t.currentRightsRevisionId} is null) and (${t.stateGeneration}=0)=(${t.currentStateRevisionId} is null) and ${t.state} in ('unconfirmed','available','withdrawn','access_restricted','superseded') and (${t.stateGeneration}>0 or ${t.state}='unconfirmed')`,
    ),
  ],
)

export const enterpriseEvidenceRightsRevisions = pgTable(
  'enterprise_evidence_rights_revisions',
  {
    ...metadata(),
    sourceRevisionId: uuid('source_revision_id').notNull(),
    sourceKind: text('source_kind').notNull(),
  },
  (t) => [
    ...scopeForeignKeys('rights', t),
    uniqueIndex('ux_evidence_rights_scope').on(t.scopeKey, t.id),
    uniqueIndex('ux_evidence_rights_source').on(t.scopeKey, t.sourceRevisionId, t.id),
    uniqueIndex('ux_evidence_rights_parent').on(t.scopeKey, t.entityId, t.id),
    uniqueIndex('ux_evidence_rights_number').on(t.scopeKey, t.entityId, t.revisionNo),
    foreignKey({
      name: 'fk_evidence_rights_source',
      columns: [t.scopeKey, t.sourceRevisionId],
      foreignColumns: [
        enterpriseEvidenceSourceRevisions.scopeKey,
        enterpriseEvidenceSourceRevisions.id,
      ],
    }).onDelete('restrict'),
    scopeCheck('ck_evidence_rights_scope', t),
  ],
)

export const enterpriseEvidenceSourceStates = pgTable(
  'enterprise_evidence_source_states',
  {
    ...metadata(),
    sourceRevisionId: uuid('source_revision_id').notNull(),
    state: text('state').notNull(),
    replacementRevisionId: uuid('replacement_revision_id'),
  },
  (t) => [
    ...scopeForeignKeys('state', t),
    uniqueIndex('ux_evidence_state_scope').on(t.scopeKey, t.id),
    uniqueIndex('ux_evidence_state_source').on(t.scopeKey, t.sourceRevisionId, t.id),
    uniqueIndex('ux_evidence_state_parent').on(t.scopeKey, t.entityId, t.id),
    uniqueIndex('ux_evidence_state_number').on(t.scopeKey, t.entityId, t.revisionNo),
    foreignKey({
      name: 'fk_evidence_state_source',
      columns: [t.scopeKey, t.sourceRevisionId],
      foreignColumns: [
        enterpriseEvidenceSourceRevisions.scopeKey,
        enterpriseEvidenceSourceRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_evidence_state_replacement',
      columns: [t.scopeKey, t.replacementRevisionId],
      foreignColumns: [
        enterpriseEvidenceSourceRevisions.scopeKey,
        enterpriseEvidenceSourceRevisions.id,
      ],
    }).onDelete('restrict'),
    scopeCheck('ck_evidence_state_scope', t),
    check(
      'ck_evidence_state_replacement',
      sql`${t.state} in ('unconfirmed','available','withdrawn','access_restricted','superseded') and (${t.state}='superseded')=(${t.replacementRevisionId} is not null) and ${t.replacementRevisionId} is distinct from ${t.sourceRevisionId}`,
    ),
  ],
)

/** 원문은 같은 scope·실제 hash 안에서만 재사용합니다. 다른 조직 hash로 원문을 찾지 않습니다. */
export const enterpriseEvidenceRawBlobs = pgTable(
  'enterprise_evidence_raw_blobs',
  {
    ...scope(),
    id: uuid('id').primaryKey(),
    rawBytesHash: text('raw_bytes_hash').notNull(),
    byteLength: integer('byte_length').notNull(),
    rawBytes: bytes('raw_bytes'),
    retentionGeneration: integer('retention_generation').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    ...scopeForeignKeys('blob', t),
    uniqueIndex('ux_evidence_blob_scope').on(t.scopeKey, t.id),
    uniqueIndex('ux_evidence_blob_hash')
      .on(t.scopeKey, t.rawBytesHash)
      .where(sql`${t.rawBytes} is not null`),
    scopeCheck('ck_evidence_blob_scope', t),
    check(
      'ck_evidence_blob_bytes',
      sql`${t.retentionGeneration}>=0 and ${t.byteLength} between 0 and 5242880 and (${t.rawBytes} is null or (octet_length(${t.rawBytes})=${t.byteLength} and encode(sha256(${t.rawBytes}),'hex')=${t.rawBytesHash}))`,
    ),
  ],
)

export const enterpriseEvidenceCaptureRevisions = pgTable(
  'enterprise_evidence_capture_revisions',
  {
    ...metadata(),
    sourceRevisionId: uuid('source_revision_id').notNull(),
    rightsRevisionId: uuid('rights_revision_id').notNull(),
    captureMode: text('capture_mode').notNull(),
    storageKind: text('storage_kind').notNull(),
    blobId: uuid('blob_id'),
    catalogEvidenceId: uuid('catalog_evidence_id'),
    catalogScopeKey: text('catalog_scope_key'),
    rawBytesHash: text('raw_bytes_hash'),
    byteLength: integer('byte_length'),
  },
  (t) => [
    ...scopeForeignKeys('capture', t),
    uniqueIndex('ux_evidence_capture_scope').on(t.scopeKey, t.id),
    uniqueIndex('ux_evidence_capture_source').on(t.scopeKey, t.sourceRevisionId, t.id),
    uniqueIndex('ux_evidence_capture_parent').on(t.scopeKey, t.entityId, t.id),
    uniqueIndex('ux_evidence_capture_number').on(t.scopeKey, t.entityId, t.revisionNo),
    foreignKey({
      name: 'fk_evidence_capture_source',
      columns: [t.scopeKey, t.sourceRevisionId],
      foreignColumns: [
        enterpriseEvidenceSourceRevisions.scopeKey,
        enterpriseEvidenceSourceRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_evidence_capture_rights',
      columns: [t.scopeKey, t.sourceRevisionId, t.rightsRevisionId],
      foreignColumns: [
        enterpriseEvidenceRightsRevisions.scopeKey,
        enterpriseEvidenceRightsRevisions.sourceRevisionId,
        enterpriseEvidenceRightsRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_evidence_capture_blob',
      columns: [t.scopeKey, t.blobId],
      foreignColumns: [enterpriseEvidenceRawBlobs.scopeKey, enterpriseEvidenceRawBlobs.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_evidence_capture_catalog',
      columns: [t.catalogEvidenceId, t.catalogScopeKey],
      foreignColumns: [sourceEvidence.id, sourceEvidence.scopeKey],
    }).onDelete('restrict'),
    scopeCheck('ck_evidence_capture_scope', t),
    check(
      'ck_evidence_capture_body',
      sql`(${t.captureMode}='link_only' and ${t.storageKind}='none' and ${t.blobId} is null and ${t.catalogEvidenceId} is null and ${t.catalogScopeKey} is null and ${t.rawBytesHash} is null and ${t.byteLength} is null) or (${t.captureMode}='stored' and ${t.rawBytesHash} is not null and ${t.byteLength} is not null and ${t.rawBytesHash} ~ '^[a-f0-9]{64}$' and ${t.byteLength}>=0 and ((${t.storageKind}='native' and ${t.blobId} is not null and ${t.catalogEvidenceId} is null and ${t.catalogScopeKey} is null) or (${t.storageKind}='catalog' and ${t.blobId} is null and ${t.catalogEvidenceId} is not null and ${t.catalogScopeKey} is not null and ${t.catalogScopeKey}='public' and ${t.scopeKey}='public')))`,
    ),
  ],
)

export const enterpriseEvidenceRevisions = pgTable(
  'enterprise_evidence_revisions',
  {
    ...metadata(),
    sourceRevisionId: uuid('source_revision_id').notNull(),
    captureRevisionId: uuid('capture_revision_id').notNull(),
    rightsRevisionId: uuid('rights_revision_id').notNull(),
    sourceKind: text('source_kind').notNull(),
    syntheticDependency: boolean('synthetic_dependency').notNull(),
    referenceRevisionId: uuid('reference_revision_id'),
    referenceScopeKey: text('reference_scope_key'),
  },
  (t) => [
    ...scopeForeignKeys('evidence', t),
    uniqueIndex('ux_enterprise_evidence_scope').on(t.scopeKey, t.id),
    uniqueIndex('ux_enterprise_evidence_org').on(t.organizationId, t.dataMode, t.id),
    uniqueIndex('ux_enterprise_evidence_parent').on(t.scopeKey, t.entityId, t.id),
    uniqueIndex('ux_enterprise_evidence_number').on(t.scopeKey, t.entityId, t.revisionNo),
    foreignKey({
      name: 'fk_enterprise_evidence_capture',
      columns: [t.scopeKey, t.sourceRevisionId, t.captureRevisionId],
      foreignColumns: [
        enterpriseEvidenceCaptureRevisions.scopeKey,
        enterpriseEvidenceCaptureRevisions.sourceRevisionId,
        enterpriseEvidenceCaptureRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_enterprise_evidence_rights',
      columns: [t.scopeKey, t.sourceRevisionId, t.rightsRevisionId],
      foreignColumns: [
        enterpriseEvidenceRightsRevisions.scopeKey,
        enterpriseEvidenceRightsRevisions.sourceRevisionId,
        enterpriseEvidenceRightsRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_enterprise_evidence_reference',
      columns: [t.referenceRevisionId, t.referenceScopeKey],
      foreignColumns: [referenceRevisions.id, referenceRevisions.scopeKey],
    }).onDelete('restrict'),
    scopeCheck('ck_enterprise_evidence_scope', t),
    check(
      'ck_enterprise_evidence_reference',
      sql`(${t.referenceRevisionId} is null)=(${t.referenceScopeKey} is null) and (${t.referenceScopeKey} is null or (${t.referenceScopeKey}='public' and ${t.scopeKey}='public'))`,
    ),
    check(
      'ck_enterprise_evidence_synthetic',
      sql`(${t.sourceKind}<>'synthetic_fixture' or ${t.syntheticDependency}=true)`,
    ),
  ],
)

/** 계약·자원 exact target의 순환 FK는 같은 migration에서 DEFERRABLE로 연결합니다. */
export const enterpriseApplicabilityRevisions = pgTable(
  'enterprise_applicability_revisions',
  {
    ...metadata(),
    evidenceScopeKey: text('evidence_scope_key').notNull(),
    evidenceRevisionId: uuid('evidence_revision_id').notNull(),
    targetType: text('target_type').notNull(),
    targetEntityId: uuid('target_entity_id'),
    targetRevisionId: uuid('target_revision_id').notNull(),
    providerOfferingEntityId: uuid('provider_offering_entity_id').generatedAlwaysAs(
      sql`CASE WHEN target_type='provider_offering' THEN target_entity_id END`,
    ),
    providerOfferingRevisionId: uuid('provider_offering_revision_id').generatedAlwaysAs(
      sql`CASE WHEN target_type='provider_offering' THEN target_revision_id END`,
    ),
    status: text('status').notNull(),
    reviewedAs: text('reviewed_as').notNull(),
    reviewerId: uuid('reviewer_id').notNull(),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }).notNull(),
    serviceEntityId: uuid('service_entity_id'),
    serviceRevisionId: uuid('service_revision_id'),
    catalogTargetRevisionId: uuid('catalog_target_revision_id'),
    catalogTargetScopeKey: text('catalog_target_scope_key'),
  },
  (t) => [
    ...scopeForeignKeys('applicability', t),
    foreignKey({
      name: 'fk_ee_applicability_reviewer',
      columns: [t.reviewerId],
      foreignColumns: [users.id],
    }).onDelete('restrict'),
    uniqueIndex('ux_evidence_applicability_scope').on(t.scopeKey, t.id),
    uniqueIndex('ux_evidence_applicability_binding').on(t.scopeKey, t.evidenceRevisionId, t.id),
    uniqueIndex('ux_evidence_applicability_org').on(t.organizationId, t.dataMode, t.id),
    uniqueIndex('ux_evidence_applicability_parent').on(t.scopeKey, t.entityId, t.id),
    uniqueIndex('ux_evidence_applicability_number').on(t.scopeKey, t.entityId, t.revisionNo),
    foreignKey({
      name: 'fk_evidence_applicability_source',
      columns: [t.evidenceScopeKey, t.evidenceRevisionId],
      foreignColumns: [enterpriseEvidenceRevisions.scopeKey, enterpriseEvidenceRevisions.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_evidence_applicability_service',
      columns: [t.organizationId, t.serviceEntityId, t.dataMode, t.serviceRevisionId],
      foreignColumns: [
        businessServiceRevisions.organizationId,
        businessServiceRevisions.serviceId,
        businessServiceRevisions.dataMode,
        businessServiceRevisions.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_evidence_applicability_catalog',
      columns: [t.catalogTargetRevisionId, t.catalogTargetScopeKey],
      foreignColumns: [referenceRevisions.id, referenceRevisions.scopeKey],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_ee_app_provider',
      columns: [
        t.organizationId,
        t.dataMode,
        t.providerOfferingEntityId,
        t.providerOfferingRevisionId,
      ],
      foreignColumns: [
        providerOfferingRevisions.organizationId,
        providerOfferingRevisions.dataMode,
        providerOfferingRevisions.entityId,
        providerOfferingRevisions.id,
      ],
    }).onDelete('restrict'),
    scopeCheck('ck_evidence_applicability_scope', t),
    check(
      'ck_evidence_applicability_source_scope',
      sql`${t.evidenceScopeKey}='public' or ${t.evidenceScopeKey}=${t.scopeKey}`,
    ),
    check(
      'ck_evidence_applicability_status',
      sql`${t.status} in ('exact','compatible','approximate','unknown','not_applicable') and ${t.reviewedAs} in ('general_reference','executed_customer_contract','observed_resource_usage')`,
    ),
    check(
      'ck_evidence_applicability_target',
      sql`(${t.targetType}='catalog_reference' and ${t.scopeKey}='public' and ${t.targetEntityId} is null and ${t.catalogTargetRevisionId} is not null and ${t.catalogTargetScopeKey} is not null and ${t.catalogTargetRevisionId}=${t.targetRevisionId} and ${t.catalogTargetScopeKey}='public' and ${t.serviceEntityId} is null and ${t.serviceRevisionId} is null) or (${t.targetType}='business_service' and ${t.organizationId} is not null and ${t.targetEntityId} is not null and ${t.serviceEntityId} is not null and ${t.serviceRevisionId} is not null and ${t.serviceEntityId}=${t.targetEntityId} and ${t.serviceRevisionId}=${t.targetRevisionId} and ${t.catalogTargetRevisionId} is null and ${t.catalogTargetScopeKey} is null) or (${t.targetType} in ('commercial_contract','resource_pool','provider_offering') and ${t.organizationId} is not null and ${t.targetEntityId} is not null and ${t.serviceEntityId} is null and ${t.serviceRevisionId} is null and ${t.catalogTargetRevisionId} is null and ${t.catalogTargetScopeKey} is null)`,
    ),
  ],
)
