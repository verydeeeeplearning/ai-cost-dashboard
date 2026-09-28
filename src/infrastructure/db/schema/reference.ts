import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { organizations } from './identity'

/** 검증한 기준정보 원문이다. 같은 릴리스 ID의 내용은 적재 유스케이스가 변경하지 않는다. */
export const referenceReleases = pgTable(
  'reference_releases',
  {
    /** 번들 JSON의 releaseId를 그대로 사용한다. */
    id: text('id').primaryKey(),
    /** 2B는 public만 적재하고, organization은 2C의 조직 계약 단가를 위해 둔다. */
    scope: text('scope').notNull(),
    /** scope가 organization일 때만 지정한다. */
    organizationId: uuid('organization_id').references(() => organizations.id, {
      onDelete: 'restrict',
    }),
    scopeKey: text('scope_key').generatedAlwaysAs(
      sql`case when "scope" = 'public' then 'public' else 'org:' || "organization_id"::text end`,
    ),
    /** 조회 API에 표시하는 릴리스 이름이다. */
    title: text('title').notNull(),
    /** 기준 단가의 ISO 4217 통화 코드다. */
    currency: text('currency').notNull(),
    /** 가격 기준 시점이며, 적재 시각과 구분한다. */
    priceAsOf: text('price_as_of').notNull(),
    /** 릴리스 원문에 기록한 검증 상태다. */
    verification: text('verification').notNull(),
    /** 2B에서 적재하는 릴리스는 published 상태다. */
    status: text('status').notNull().default('published'),
    /** 부분 고유 인덱스로 전체 릴리스 중 1개만 true를 허용한다. */
    isDefault: boolean('is_default').notNull().default(false),
    /** 2A 스키마 검증을 통과한 릴리스 JSON 원문이다. */
    content: jsonb('content').notNull(),
    /** 같은 릴리스 ID의 내용 변경을 감지하는 64자 해시다. */
    contentHash: text('content_hash').notNull(),
    /** DB에 원문을 처음 적재한 시각이다. */
    loadedAt: timestamp('loaded_at', { withTimezone: true }).notNull().defaultNow(),
    /** 원문 적재 경로이며, 번들 적재에는 bundle을 기록한다. */
    loadedBySource: text('loaded_by_source').notNull(),
  },
  (table) => [
    check('ck_reference_releases_id', sql`${table.id} ~ '^[a-z0-9][a-z0-9-]*$'`),
    check('ck_reference_releases_scope', sql`${table.scope} in ('public', 'organization')`),
    check(
      'ck_reference_releases_public_default',
      sql`not ${table.isDefault} or ${table.scope} = 'public'`,
    ),
    check(
      'ck_reference_releases_organization_scope',
      sql`(${table.scope} = 'organization') = (${table.organizationId} is not null)`,
    ),
    check('ck_reference_releases_title', sql`char_length(${table.title}) between 1 and 200`),
    check('ck_reference_releases_currency', sql`${table.currency} ~ '^[A-Z]{3}$'`),
    check(
      'ck_reference_releases_price_as_of',
      sql`char_length(${table.priceAsOf}) between 1 and 64`,
    ),
    check(
      'ck_reference_releases_verification',
      sql`${table.verification} in ('unverified', 'verified')`,
    ),
    check('ck_reference_releases_status', sql`${table.status} = 'published'`),
    check('ck_reference_releases_content_hash', sql`${table.contentHash} ~ '^[0-9a-f]{64}$'`),
    check(
      'ck_reference_releases_loaded_by_source',
      sql`char_length(${table.loadedBySource}) between 1 and 100`,
    ),
    uniqueIndex('ux_reference_releases_default')
      .on(table.isDefault)
      .where(sql`${table.isDefault}`),
    uniqueIndex('ux_reference_releases_scope_id').on(table.scopeKey, table.id),
  ],
)

/** 모델 목록의 원문은 기준정보 릴리스 1개에 1개만 저장한다. */
export const modelCatalogs = pgTable(
  'model_catalogs',
  {
    /** 모델 목록과 기준정보 릴리스를 1:1로 연결한다. */
    releaseId: text('release_id')
      .primaryKey()
      .references(() => referenceReleases.id, { onDelete: 'restrict' }),
    /** 2A 스키마 검증을 통과한 모델 목록 JSON 원문이다. */
    content: jsonb('content').notNull(),
    /** 모델 목록 원문의 64자 해시다. */
    contentHash: text('content_hash').notNull(),
    /** 모델 목록 원문을 처음 적재한 시각이다. */
    loadedAt: timestamp('loaded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('ck_model_catalogs_content_hash', sql`${table.contentHash} ~ '^[0-9a-f]{64}$'`),
  ],
)
