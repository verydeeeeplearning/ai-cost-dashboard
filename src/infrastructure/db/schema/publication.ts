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
import { referenceReleases } from './reference'

/** 발행 자료의 범위 키는 조직 ID와 항상 일치한다. */
const scopeColumns = () => ({
  scopeKey: text('scope_key').notNull(),
  organizationId: uuid('organization_id').references(() => organizations.id, {
    onDelete: 'restrict',
  }),
})

export const referenceRevisions = pgTable(
  'reference_revisions',
  {
    id: uuid('id').primaryKey(),
    scope: text('scope').notNull(),
    ...scopeColumns(),
    kind: text('kind').notNull(),
    logicalKey: text('logical_key').notNull(),
    payloadVersion: integer('payload_version').notNull(),
    payload: jsonb('payload').notNull(),
    contentHash: text('content_hash').notNull(),
    evidenceIds: uuid('evidence_ids')
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'restrict' }),
    createdBySource: text('created_by_source'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /**
     * 가격 개정의 공급업체 시장 차원이다(2D 단계 5). 원문(payload.market)에서 계산하므로 원문과 내용 해시는 바뀌지
     * 않고, 차원이 없는 기존 가격은 직판·표준·목록가로 조회한다. 가격이 아닌 개정은 null이다.
     */
    vendorChannel: text('vendor_channel').generatedAlwaysAs(
      sql`case when "kind" = 'price' then coalesce("payload"->'market'->>'vendorChannel', 'direct') end`,
    ),
    quantization: text('quantization').generatedAlwaysAs(
      sql`case when "kind" = 'price' then "payload"->'market'->>'quantization' end`,
    ),
    serviceTier: text('service_tier').generatedAlwaysAs(
      sql`case when "kind" = 'price' then coalesce("payload"->'market'->>'serviceTier', 'standard') end`,
    ),
    priceKind: text('price_kind').generatedAlwaysAs(
      sql`case when "kind" = 'price' then coalesce("payload"->'market'->>'priceKind', 'list') end`,
    ),
  },
  (table) => [
    uniqueIndex('ux_reference_revisions_id_scope').on(table.id, table.scopeKey),
    index('ix_reference_revisions_vendor').on(
      table.scopeKey,
      table.kind,
      table.vendorChannel,
      table.serviceTier,
      table.priceKind,
    ),
    uniqueIndex('ux_reference_revisions_content').on(
      table.scopeKey,
      table.kind,
      table.logicalKey,
      table.contentHash,
    ),
    index('ix_reference_revisions_scope_created').on(table.scopeKey, table.createdAt, table.id),
    check(
      'ck_reference_revisions_scope',
      sql`(${table.scope} = 'public' and ${table.organizationId} is null and ${table.scopeKey} = 'public') or (${table.scope} = 'organization' and ${table.organizationId} is not null and ${table.scopeKey} = 'org:' || ${table.organizationId}::text)`,
    ),
    check(
      'ck_reference_revisions_kind',
      sql`${table.kind} in ('model','model_performance','price','infrastructure','throughput','fx')`,
    ),
    check(
      'ck_reference_revisions_payload',
      sql`${table.payloadVersion} > 0 and jsonb_typeof(${table.payload}) = 'object'`,
    ),
    check('ck_reference_revisions_hash', sql`${table.contentHash} ~ '^[a-f0-9]{64}$'`),
    check('ck_reference_revisions_key', sql`char_length(${table.logicalKey}) between 1 and 200`),
    check(
      'ck_reference_revisions_creator',
      sql`(${table.createdBy} is null) <> (${table.createdBySource} is null) and (${table.createdBySource} is null or ${table.createdBySource} in ('reference_seed','catalog_cron','auto_publish_policy'))`,
    ),
    check(
      'ck_reference_revisions_market',
      sql`${table.kind} <> 'price' or not (${table.payload} ? 'market') or (jsonb_typeof(${table.payload}->'market') = 'object' and coalesce(${table.payload}->'market'->>'vendorChannel', 'direct') in ('direct','csp_managed','aggregator') and coalesce(${table.payload}->'market'->>'serviceTier', 'standard') in ('standard','batch','priority','flex') and coalesce(${table.payload}->'market'->>'priceKind', 'list') in ('list','contract','aggregator') and (${table.payload}->'market'->>'quantization' is null or (${table.payload}->'market'->>'quantization') ~ '^[a-z0-9][a-z0-9._-]{0,31}$'))`,
    ),
    // 성능 곡선 개정(2C 5-5)은 원문 근거, 곡선 ID, 측정점 1~64개가 있어야 한다.
    check(
      'ck_reference_revisions_throughput',
      sql`${table.kind} <> 'throughput' or (${table.payload} ?& array['curveId','points'] and jsonb_typeof(${table.payload}->'curveId') = 'string' and jsonb_typeof(${table.payload}->'points') = 'array' and jsonb_array_length(${table.payload}->'points') between 1 and 64 and cardinality(${table.evidenceIds}) > 0)`,
    ),
    check(
      'ck_reference_revisions_price_evidence_currency',
      sql`${table.kind} <> 'price' or (jsonb_typeof(${table.payload}->'currency') = 'string' and cardinality(${table.evidenceIds}) > 0)`,
    ),
    check(
      'ck_reference_revisions_price',
      sql`${table.kind} <> 'price' or (${table.payload} ?& array['rate','unitQuantity','currency'] and jsonb_typeof(${table.payload}->'rate') = 'string' and jsonb_typeof(${table.payload}->'unitQuantity') = 'string' and (${table.payload}->>'rate') ~ '^([0-9]+([.][0-9]{1,12})?|-0+([.]0{1,12})?)$' and (${table.payload}->>'unitQuantity') ~ '^0*[1-9][0-9]*([.]0{1,12})?$' and char_length(${table.payload}->>'rate') <= 40 and char_length(${table.payload}->>'unitQuantity') <= 40 and (${table.payload}->>'currency') ~ '^[A-Z]{3}$')`,
    ),
  ],
)

/** 정상 발행은 승인한 변경 개정과 승인을 참조한다(0008). bootstrap은 기존 번들의 호환 연결이다. */
export const catalogReleaseManifests = pgTable(
  'catalog_release_manifests',
  {
    releaseId: text('release_id')
      .primaryKey()
      .references(() => referenceReleases.id, { onDelete: 'restrict' }),
    ...scopeColumns(),
    basePublicReleaseId: text('base_public_release_id').references(() => referenceReleases.id, {
      onDelete: 'restrict',
    }),
    contractPolicy: text('contract_policy'),
    source: text('source').notNull(),
    /** 승인한 변경 개정과 승인의 외래키는 순환 참조를 피하려고 0008의 SQL에서 추가한다. */
    changeSetRevisionId: uuid('change_set_revision_id'),
    approvalId: uuid('approval_id'),
    manifest: jsonb('manifest').notNull(),
    contentHash: text('content_hash').notNull(),
    publishedBy: uuid('published_by').references(() => users.id, { onDelete: 'restrict' }),
    /** 시스템 정책이 발행했으면 정책 이름이다(2D 단계 5). 사용자 발행이면 null이다. */
    publishedBySource: text('published_by_source'),
    publishedAt: timestamp('published_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('ux_catalog_release_manifests_scope_id').on(table.scopeKey, table.releaseId),
    index('ix_catalog_release_manifests_scope_published').on(
      table.scopeKey,
      table.publishedAt,
      table.releaseId,
    ),
    check(
      'ck_catalog_release_manifests_policy_required',
      sql`${table.scopeKey} = 'public' or ${table.contractPolicy} is not null`,
    ),
    check(
      'ck_catalog_release_manifests_scope',
      sql`(${table.organizationId} is null and ${table.scopeKey} = 'public' and ${table.contractPolicy} is null) or (${table.organizationId} is not null and ${table.scopeKey} = 'org:' || ${table.organizationId}::text and ${table.basePublicReleaseId} is not null and ${table.contractPolicy} in ('contract_required','contract_then_public'))`,
    ),
    check(
      'ck_catalog_release_manifests_source',
      sql`(${table.source} = 'bootstrap' and ${table.changeSetRevisionId} is null and ${table.approvalId} is null and ${table.publishedBy} is null and ${table.publishedBySource} is null) or (${table.source} = 'publication' and ${table.changeSetRevisionId} is not null and ${table.approvalId} is not null and ((${table.publishedBy} is not null and ${table.publishedBySource} is null) or (${table.publishedBy} is null and ${table.publishedBySource} = 'auto_publish_policy')))`,
    ),
    check('ck_catalog_release_manifests_hash', sql`${table.contentHash} ~ '^[a-f0-9]{64}$'`),
    check(
      'ck_catalog_release_manifests_document',
      sql`jsonb_typeof(${table.manifest}) = 'object' and ${table.manifest} ?& array['schemaVersion','releaseHash','catalogHash','referenceRevisionIds'] and jsonb_typeof(${table.manifest}->'referenceRevisionIds') = 'array' and (${table.manifest}->>'schemaVersion' = '1' or (${table.manifest}->>'schemaVersion' = '2' and ${table.manifest} ?& array['modelRevisionIds','modelAliasIds'] and jsonb_typeof(${table.manifest}->'modelRevisionIds') = 'array' and jsonb_typeof(${table.manifest}->'modelAliasIds') = 'array'))`,
    ),
  ],
)

export const catalogReleaseItems = pgTable(
  'catalog_release_items',
  {
    releaseId: text('release_id')
      .notNull()
      .references(() => catalogReleaseManifests.releaseId, { onDelete: 'restrict' }),
    revisionId: uuid('revision_id').notNull(),
    logicalKey: text('logical_key').notNull(),
    scopeKey: text('scope_key').notNull(),
  },
  (table) => [
    primaryKey({ name: 'pk_catalog_release_items', columns: [table.releaseId, table.logicalKey] }),
    foreignKey({
      name: 'fk_catalog_release_items_revision_scope',
      columns: [table.revisionId, table.scopeKey],
      foreignColumns: [referenceRevisions.id, referenceRevisions.scopeKey],
    }).onDelete('restrict'),
    index('ix_catalog_release_items_revision').on(table.revisionId),
  ],
)

export const catalogReleaseHeads = pgTable(
  'catalog_release_heads',
  {
    ...scopeColumns(),
    currentReleaseId: text('current_release_id').notNull(),
    generation: integer('generation').notNull(),
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'restrict' }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ name: 'pk_catalog_release_heads', columns: [table.scopeKey] }),
    foreignKey({
      name: 'fk_catalog_release_heads_scope_release',
      columns: [table.scopeKey, table.currentReleaseId],
      foreignColumns: [catalogReleaseManifests.scopeKey, catalogReleaseManifests.releaseId],
    }).onDelete('restrict'),
    check(
      'ck_catalog_release_heads_scope',
      sql`(${table.organizationId} is null and ${table.scopeKey} = 'public') or (${table.organizationId} is not null and ${table.scopeKey} = 'org:' || ${table.organizationId}::text)`,
    ),
    check('ck_catalog_release_heads_generation', sql`${table.generation} > 0`),
  ],
)

export const catalogReleaseWithdrawals = pgTable(
  'catalog_release_withdrawals',
  {
    id: uuid('id').primaryKey(),
    releaseId: text('release_id').notNull(),
    scopeKey: text('scope_key').notNull(),
    replacementReleaseId: text('replacement_release_id').notNull(),
    reason: text('reason').notNull(),
    withdrawnBy: uuid('withdrawn_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    withdrawnAt: timestamp('withdrawn_at', { withTimezone: true }).notNull().defaultNow(),
    requestId: text('request_id').notNull(),
  },
  (table) => [
    uniqueIndex('ux_catalog_release_withdrawals_release').on(table.releaseId),
    foreignKey({
      name: 'fk_catalog_withdrawals_release_scope',
      columns: [table.scopeKey, table.releaseId],
      foreignColumns: [catalogReleaseManifests.scopeKey, catalogReleaseManifests.releaseId],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_catalog_withdrawals_replacement_scope',
      columns: [table.scopeKey, table.replacementReleaseId],
      foreignColumns: [catalogReleaseManifests.scopeKey, catalogReleaseManifests.releaseId],
    }).onDelete('restrict'),
    check(
      'ck_catalog_release_withdrawals_replacement',
      sql`${table.releaseId} <> ${table.replacementReleaseId}`,
    ),
    check(
      'ck_catalog_release_withdrawals_reason',
      sql`char_length(trim(${table.reason})) between 1 and 500`,
    ),
    check(
      'ck_catalog_release_withdrawals_request',
      sql`char_length(${table.requestId}) between 1 and 200`,
    ),
  ],
)

/** 서버 등록부의 출처와 키 참조만 저장한다. 비밀 값과 임의 요청 URL은 저장하지 않는다. */
export const catalogSources = pgTable(
  'catalog_sources',
  {
    id: uuid('id').primaryKey(),
    kind: text('kind').notNull(),
    ...scopeColumns(),
    connectorType: text('connector_type').notNull(),
    modelMappingAliasIds: uuid('model_mapping_alias_ids').array(),
    allowedOrigin: text('allowed_origin'),
    allowedPath: text('allowed_path'),
    targetFilter: jsonb('target_filter').notNull().default({}),
    parserVersion: text('parser_version').notNull(),
    enabled: boolean('enabled').notNull().default(false),
    /** 등급 A 변경의 자동 발행 허용이다(2D 단계 5). 기본값은 끔이고, 공개 출처만 자동 발행에 사용한다. */
    autoPublish: boolean('auto_publish').notNull().default(false),
    freshnessHours: integer('freshness_hours').notNull(),
    warningPolicy: jsonb('warning_policy').notNull().default({}),
    credentialRef: text('credential_ref'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('ux_catalog_sources_id_scope').on(table.id, table.scopeKey),
    index('ix_catalog_sources_scope_kind').on(table.scopeKey, table.kind),
    check(
      'ck_catalog_sources_scope',
      sql`(${table.organizationId} is null and ${table.scopeKey} = 'public') or (${table.organizationId} is not null and ${table.scopeKey} = 'org:' || ${table.organizationId}::text)`,
    ),
    check(
      'ck_catalog_sources_kind',
      sql`${table.kind} in ('model','model_performance','price','throughput','fx','billing_api','billing_csv') and (${table.kind} not in ('billing_api','billing_csv') or ${table.organizationId} is not null)`,
    ),
    check(
      'ck_catalog_sources_versions',
      sql`char_length(${table.connectorType}) between 1 and 100 and char_length(${table.parserVersion}) between 1 and 100 and ${table.freshnessHours} > 0`,
    ),
    check(
      'ck_catalog_sources_policies',
      sql`jsonb_typeof(${table.targetFilter}) = 'object' and jsonb_typeof(${table.warningPolicy}) = 'object'`,
    ),
    check(
      'ck_catalog_sources_origin',
      sql`(${table.allowedOrigin} is null or ${table.allowedOrigin} ~ '^https://[^/?#@]+$') and (${table.allowedPath} is null or ${table.allowedPath} like '/%')`,
    ),
    check(
      'ck_catalog_sources_auto_publish',
      sql`not ${table.autoPublish} or ${table.organizationId} is null`,
    ),
    check(
      'ck_catalog_sources_credential',
      sql`${table.credentialRef} is null or ${table.credentialRef} ~ '^[A-Z][A-Z0-9_]{0,99}$'`,
    ),
  ],
)

export const modelAliases = pgTable(
  'model_aliases',
  {
    id: uuid('id').primaryKey(),
    sourceId: uuid('source_id')
      .notNull()
      .references(() => catalogSources.id, { onDelete: 'restrict' }),
    providerModelId: text('provider_model_id').notNull(),
    /** 기존 불변 대응에 추정 값을 입력하지 않고, 신규 대응만 조건과 원문 근거를 고정한다. */
    channel: text('channel'),
    region: text('region'),
    evidenceIds: uuid('evidence_ids')
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    modelRevisionId: uuid('model_revision_id')
      .notNull()
      .references(() => referenceRevisions.id, { onDelete: 'restrict' }),
    contentHash: text('content_hash').notNull(),
    approvedBy: uuid('approved_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    approvedAt: timestamp('approved_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('ux_model_aliases_mapping').on(
      table.sourceId,
      table.providerModelId,
      table.modelRevisionId,
      sql`coalesce(${table.channel}, '')`,
      sql`coalesce(${table.region}, '')`,
    ),
    index('ix_model_aliases_revision').on(table.modelRevisionId),
    check('ck_model_aliases_hash', sql`${table.contentHash} ~ '^[a-f0-9]{64}$'`),
    check(
      'ck_model_aliases_conditions',
      sql`${table.channel} is null or (char_length(${table.channel}) between 1 and 200 and cardinality(${table.evidenceIds}) > 0 and (${table.region} is null or char_length(${table.region}) between 1 and 200))`,
    ),
    check(
      'ck_model_aliases_external_id',
      sql`char_length(${table.providerModelId}) between 1 and 200`,
    ),
  ],
)
