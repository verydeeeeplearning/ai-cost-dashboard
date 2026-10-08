import 'server-only'
import { sql } from 'drizzle-orm'
import { ApplicationError } from '@/application/errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import { PlatformError } from '@/application/platform/platform-errors'
import type { CatalogReadContext } from '@/application/platform/ports/catalog-metadata'
import type {
  CatalogListQuery,
  CatalogPublicationReader,
  PublishedCatalogPage,
  ReleaseData,
} from '@/application/platform/ports/catalog-publications'
import { validateModelCatalogPrices } from '@/application/reference-data/validate-model-catalog-prices'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { parseReferenceRelease } from '@/infrastructure/reference-data/json-reference-data-repository'
import { JsonModelCatalogRepository } from '@/infrastructure/reference-data/json-model-catalog-repository'
import type { CatalogDocument } from '@/infrastructure/reference-data/catalog-schema'
import { catalogManifestSchema } from '@/infrastructure/reference-data/catalog-manifest-schema'
import type { SqlExecutor } from '@/infrastructure/db/database-health'
import { catalogActorIsActive, catalogScopeFilter, catalogScopeKey } from './catalog-scope'
import { decodePageCursor, encodePageCursor } from './page-cursor'
import { Decimal } from '@/domain/value-objects/decimal'
import { priceRevisionOf } from '@/domain/platform/catalog/price-revision'
import { priceRevisionSchema } from '@/infrastructure/reference-data/price-selection-schema'
import type {
  PublishedPriceObservationData,
  PriceObservation,
} from '@/application/reference-data/price-observations'

interface SummaryRow {
  id: string
  scope: 'public' | 'organization'
  organization_id: string | null
  base_public_release_id: string | null
  contract_policy: 'contract_required' | 'contract_then_public' | null
  title: string
  published_at: string
  cursor_time: string
  verification: 'verified' | 'unverified'
  content_hash: string
  current_release_id: string | null
  withdrawal_reason: string | null
  withdrawn_at: string | null
  replacement_release_id: string | null
}
interface DataRow {
  content: unknown
  catalog: unknown
  manifest: Record<string, unknown>
  content_hash: string
  catalog_hash: string
  manifest_hash: string
  base_public_release_id: string | null
  contract_policy: string | null
  source: string
  revisions: {
    id: string
    kind: string
    scope_key: string
    logical_key: string
    payload: Record<string, unknown>
    content_hash: string
  }[]
}

/** 현재 자격을 매번 확인하고, 범위·원문 해시로 검증한 불변 자료만 캐시에 보관한다. */
export class DbCatalogPublicationRepository implements CatalogPublicationReader {
  private readonly context: CatalogReadContext
  private readonly cache = new Map<string, Promise<ReleaseData>>()
  constructor(
    private readonly database: SqlExecutor,
    context: CatalogReadContext = { kind: 'public' },
  ) {
    this.context = Object.freeze({ ...context })
  }

  async list(query: CatalogListQuery): Promise<PublishedCatalogPage> {
    if (!Number.isInteger(query.limit) || query.limit < 1 || query.limit > 100)
      throw new PlatformError('VALIDATION_FAILED')
    const scopeKey = catalogScopeKey(this.context)
    const cursor = query.cursor === undefined ? null : decodePageCursor(query.cursor, 3)
    if (
      cursor !== null &&
      (cursor[0] !== scopeKey ||
        typeof cursor[1] !== 'string' ||
        cursor[1].length > 50 ||
        Number.isNaN(Date.parse(cursor[1])) ||
        typeof cursor[2] !== 'string' ||
        !/^[a-z0-9][a-z0-9-]{0,199}$/.test(cursor[2]))
    )
      throw new PlatformError('VALIDATION_FAILED', '목록 커서를 읽을 수 없다.')
    const result = (await this.database.execute(sql`
      with available as (
        select r.id, r.scope, r.organization_id, r.title, r.verification, r.content_hash,
          m.base_public_release_id, m.contract_policy, m.published_at, m.published_at::text as cursor_time,
          h.current_release_id, w.reason as withdrawal_reason, w.withdrawn_at, w.replacement_release_id
        from reference_releases r join catalog_release_manifests m on m.release_id=r.id
        left join catalog_release_heads h on h.scope_key=r.scope_key
        left join catalog_release_withdrawals w on w.release_id=r.id
        where r.status='published' and ${catalogScopeFilter(this.context, 'r')}
          and (${query.includeWithdrawn} or w.id is null)
          ${cursor === null ? sql`` : sql`and (m.published_at,r.id collate "C") < (${cursor[1]}::timestamptz,${cursor[2]}::text collate "C")`}
        order by m.published_at desc, r.id collate "C" desc limit ${query.limit + 1}
      )
      select ${catalogActorIsActive(this.context)} as authorized, (select h.current_release_id from catalog_release_heads h
        join reference_releases r on r.id=h.current_release_id
        where h.scope_key=${scopeKey} and ${catalogScopeFilter(this.context, 'r')}) as current_release_id,
        coalesce((select jsonb_agg(a order by a.published_at desc,a.id collate "C" desc) from available a),'[]'::jsonb) as items
    `)) as {
      rows: { authorized: boolean; current_release_id: string | null; items: SummaryRow[] }[]
    }
    const row = result.rows[0]!
    if (!row.authorized) throw new ApplicationError('RELEASE_NOT_FOUND', '조회할 조직 자료가 없다.')
    const page = row.items.slice(0, query.limit)
    const last = page.at(-1)
    return deepFreeze({
      currentReleaseId: row.current_release_id,
      items: page.map((item) => ({
        releaseId: item.id,
        scope:
          item.scope === 'public'
            ? { kind: 'public' as const }
            : { kind: 'organization' as const, organizationId: item.organization_id! },
        basePublicReleaseId: item.base_public_release_id,
        contractPolicy: item.contract_policy,
        title: item.title,
        publishedAt: new Date(item.published_at).toISOString(),
        verification: item.verification,
        contentHash: item.content_hash,
        isCurrent: item.id === item.current_release_id,
        withdrawal:
          item.withdrawal_reason === null
            ? null
            : {
                reason: item.withdrawal_reason,
                withdrawnAt: new Date(item.withdrawn_at!).toISOString(),
                replacementReleaseId: item.replacement_release_id!,
              },
      })),
      nextCursor:
        row.items.length > query.limit && last !== undefined
          ? encodePageCursor([scopeKey, last.cursor_time, last.id])
          : null,
    })
  }

  async readData(releaseId: string): Promise<ReleaseData> {
    const result = (await this.database.execute(sql`
      select r.content,r.content_hash,c.content as catalog,c.content_hash as catalog_hash,
        m.manifest,m.content_hash as manifest_hash,m.base_public_release_id,m.contract_policy,m.source,
        coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'kind',v.kind,'scope_key',v.scope_key,
          'logical_key',v.logical_key,'payload',v.payload,'content_hash',v.content_hash) order by v.id)
          from catalog_release_items i join reference_revisions v on v.id=i.revision_id
          where i.release_id=r.id),'[]'::jsonb) as revisions
      from reference_releases r join model_catalogs c on c.release_id=r.id
      join catalog_release_manifests m on m.release_id=r.id
      where r.id=${releaseId} and r.status='published' and ${catalogScopeFilter(this.context, 'r')}
    `)) as { rows: DataRow[] }
    const row = result.rows[0]
    if (row === undefined) throw new ApplicationError('RELEASE_NOT_FOUND', '발행 자료가 없다.')
    const key = [
      catalogScopeKey(this.context),
      releaseId,
      row.content_hash,
      row.catalog_hash,
      row.manifest_hash,
    ].join(':')
    const cached = this.cache.get(key)
    if (cached !== undefined) return cached
    const reading = this.validateData(releaseId, row)
    this.cache.set(key, reading)
    try {
      return await reading
    } catch (error) {
      this.cache.delete(key)
      throw error
    }
  }

  /** 불변 고정 proof의 내부 대사용이다. 접근 권한을 부여하지 않으며 HTTP reader가 호출하지 않는다. */
  async readFixedDataForIntegrity(releaseId: string): Promise<ReleaseData> {
    const result = (await this.database.execute(sql`
      select r.content,r.content_hash,c.content as catalog,c.content_hash as catalog_hash,
        m.manifest,m.content_hash as manifest_hash,m.base_public_release_id,m.contract_policy,m.source,
        coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'kind',v.kind,'scope_key',v.scope_key,
          'logical_key',v.logical_key,'payload',v.payload,'content_hash',v.content_hash) order by v.id)
          from catalog_release_items i join reference_revisions v on v.id=i.revision_id
          where i.release_id=r.id),'[]'::jsonb) as revisions
      from reference_releases r join model_catalogs c on c.release_id=r.id
      join catalog_release_manifests m on m.release_id=r.id
      where r.id=${releaseId} and r.status='published' and ${this.context.kind === 'public' ? sql`r.scope='public'` : sql`r.scope='organization' and r.organization_id=${this.context.organizationId}`}
    `)) as { rows: DataRow[] }
    const row = result.rows[0]
    if (row === undefined) throw new PlatformError('INTEGRITY_VIOLATION')
    return this.validateData(releaseId, row)
  }

  private async validateData(releaseId: string, row: DataRow): Promise<ReleaseData> {
    const hasher = new Sha256Hasher()
    const hash = (value: unknown) => hasher.sha256Hex(canonicalJson(value))
    const fail = () => {
      throw new PlatformError('INTEGRITY_VIOLATION', '발행 원문과 항목 참조가 다르다.')
    }
    const parsedManifest = catalogManifestSchema.safeParse(row.manifest)
    if (!parsedManifest.success) fail()
    if (
      (await hash(row.content)) !== row.content_hash ||
      (await hash(row.catalog)) !== row.catalog_hash ||
      (await hash(row.manifest)) !== row.manifest_hash ||
      row.manifest.releaseHash !== row.content_hash ||
      row.manifest.catalogHash !== row.catalog_hash ||
      row.manifest.basePublicReleaseId !== row.base_public_release_id ||
      row.manifest.contractPolicy !== row.contract_policy
    )
      fail()
    const ids = row.revisions.map((revision) => revision.id).sort()
    if (
      !Array.isArray(row.manifest.referenceRevisionIds) ||
      canonicalJson([...row.manifest.referenceRevisionIds].sort()) !== canonicalJson(ids)
    )
      fail()
    for (const revision of row.revisions) {
      if (
        (revision.scope_key !== 'public' && revision.scope_key !== catalogScopeKey(this.context)) ||
        (await hash(revision.payload)) !== revision.content_hash
      )
        fail()
    }
    const release = parseReferenceRelease(row.content)
    if (release.releaseId !== releaseId) fail()
    const catalog = await new JsonModelCatalogRepository({
      [releaseId]: async () => row.catalog,
    }).getCatalog(releaseId)
    const modelAliases: NonNullable<ReleaseData['modelAliases']>[number][] = []
    const modelRevisions: NonNullable<ReleaseData['modelRevisions']>[number][] = []
    if (parsedManifest.success && parsedManifest.data.schemaVersion === 2) {
      const manifest = parsedManifest.data
      const modelIds = new Set(manifest.modelRevisionIds)
      for (const id of modelIds) {
        const revision = row.revisions.find((item) => item.id === id)
        // 전체 원문 해시와 스키마는 검사했다. trim한 표시 값 대신 고정한 원문 정의끼리 대조한다.
        const model = (row.catalog as CatalogDocument).models.find(
          (item) => item.id === revision?.payload.id,
        )
        if (
          revision?.kind !== 'model' ||
          model === undefined ||
          canonicalJson(model) !== canonicalJson(revision.payload)
        )
          fail()
        modelRevisions.push({ modelId: model!.id, modelRevisionId: id })
      }
      const rows = (await this.database.execute(sql`select a.*,s.scope_key as source_scope
        from model_aliases a join catalog_sources s on s.id=a.source_id
        where a.id in (select jsonb_array_elements_text(${JSON.stringify(manifest.modelAliasIds)}::jsonb)::uuid)`)) as {
        rows: Record<string, unknown>[]
      }
      if (rows.rows.length !== manifest.modelAliasIds.length) fail()
      const aliasesById = new Map(rows.rows.map((value) => [value.id, value]))
      for (const aliasId of manifest.modelAliasIds) {
        const value = aliasesById.get(aliasId)
        if (value === undefined) fail()
        const alias = value as {
          id: string
          source_id: string
          provider_model_id: string
          channel: string | null
          region: string | null
          model_revision_id: string
          evidence_ids: string[]
          content_hash: string
          source_scope: string
        }
        if (
          alias.channel === null ||
          !modelIds.has(alias.model_revision_id) ||
          (alias.source_scope !== 'public' &&
            alias.source_scope !== catalogScopeKey(this.context)) ||
          (await hash({
            sourceId: alias.source_id,
            providerModelId: alias.provider_model_id,
            channel: alias.channel,
            region: alias.region,
            modelRevisionId: alias.model_revision_id,
            evidenceIds: alias.evidence_ids,
          })) !== alias.content_hash
        )
          fail()
        modelAliases.push({
          modelId: row.revisions.find((revision) => revision.id === alias.model_revision_id)!
            .payload.id as string,
          providerModelId: alias.provider_model_id,
        })
      }
    }
    validateModelCatalogPrices(release, catalog)
    if (release.publication !== undefined) {
      const publication = release.publication
      const expectedScope =
        this.context.kind === 'public'
          ? { kind: 'public' }
          : { kind: 'organization', organizationId: this.context.organizationId }
      if (
        canonicalJson(publication.scope) !== canonicalJson(expectedScope) ||
        publication.basePublicReleaseId !== row.base_public_release_id ||
        publication.contractPolicy !== row.contract_policy ||
        canonicalJson([...publication.referenceRevisionIds].sort()) !== canonicalJson(ids)
      )
        fail()
      for (const option of release.options) {
        for (const price of option.priceSelection?.revisions ?? []) {
          const stored = row.revisions.find((revision) => revision.id === price.id)
          if (
            stored === undefined ||
            stored.kind !== 'price' ||
            stored.scope_key !==
              (price.scope.kind === 'public'
                ? 'public'
                : 'org:' + price.scope.organizationId.toLowerCase()) ||
            stored.logical_key !== price.logicalKey ||
            stored.content_hash !== price.contentHash ||
            canonicalJson({
              ...stored.payload,
              id: stored.id,
              contentHash: stored.content_hash,
            }) !== canonicalJson(price)
          )
            fail()
        }
        for (const rate of option.priceSelection?.query.conversionRates ?? []) {
          const stored = row.revisions.find((revision) => revision.id === rate.revisionId)
          if (
            stored === undefined ||
            stored.kind !== 'fx' ||
            stored.payload.from !== 'USD' ||
            stored.payload.to !== rate.currency ||
            typeof stored.payload.rate !== 'string'
          )
            fail()
          try {
            if (!Decimal.parse(stored!.payload.rate as string).equals(rate.perUsd)) fail()
          } catch {
            fail()
          }
        }
      }
    } else if (row.source !== 'bootstrap') fail()
    return deepFreeze({
      ...(parsedManifest.success && parsedManifest.data.schemaVersion === 2
        ? { modelAliases, modelRevisions }
        : {}),
      releaseDocument: row.content,
      modelCatalogDocument: row.catalog,
      manifest: row.manifest,
      contentHashes: {
        release: row.content_hash,
        catalog: row.catalog_hash,
        manifest: row.manifest_hash,
        modelAliases: await hash(modelAliases),
        modelRevisions: await hash(modelRevisions),
      },
    })
  }

  async readPriceObservations(releaseId: string): Promise<PublishedPriceObservationData> {
    const data = await this.readData(releaseId)
    const ids = data.manifest.referenceRevisionIds as readonly string[]
    const result = (await this.database.execute(sql`
      select v.id,v.scope_key,v.logical_key,v.payload,v.content_hash,
        coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'sourceUrl',e.source_url,
          'observedAt',e.observed_at,'rawHash',e.raw_hash) order by e.id)
          from source_evidence e where e.scope_key=v.scope_key
          and e.id::text in (select jsonb_array_elements_text(v.payload->'evidenceIds'))),'[]'::jsonb) as evidence
      from catalog_release_items i join reference_revisions v on v.id=i.revision_id
      join reference_releases r on r.id=i.release_id
      where i.release_id=${releaseId} and v.kind='price' and r.status='published'
        and ${catalogScopeFilter(this.context, 'r')} order by v.id
    `)) as { rows: Record<string, unknown>[] }
    const hasher = new Sha256Hasher()
    const hash = (value: unknown) => hasher.sha256Hex(canonicalJson(value))
    const observations: PriceObservation[] = []
    for (const raw of result.rows) {
      const row = raw as {
        id: string
        scope_key: string
        logical_key: string
        payload: Record<string, unknown>
        content_hash: string
        evidence: PriceObservation['evidence']
      }
      const parsed = priceRevisionSchema.safeParse({
        ...row.payload,
        id: row.id,
        contentHash: row.content_hash,
      })
      if (
        !parsed.success ||
        !ids.includes(row.id) ||
        (await hash(row.payload)) !== row.content_hash
      )
        throw new PlatformError('INTEGRITY_VIOLATION', '수집 가격 원문과 발행 참조가 다르다.')
      const price = parsed.data
      if (
        price.logicalKey !== row.logical_key ||
        row.scope_key !==
          (price.scope.kind === 'public'
            ? 'public'
            : 'org:' + price.scope.organizationId.toLowerCase()) ||
        (row.scope_key !== 'public' && row.scope_key !== catalogScopeKey(this.context))
      )
        throw new PlatformError('INTEGRITY_VIOLATION', '수집 가격의 범위가 다르다.')
      try {
        priceRevisionOf(price)
      } catch {
        throw new PlatformError('INTEGRITY_VIOLATION', '수집 가격의 형식이 올바르지 않다.')
      }
      observations.push({
        price,
        evidence: row.evidence.map((evidence) => ({
          ...evidence,
          observedAt: new Date(evidence.observedAt).toISOString(),
        })),
      })
    }
    const scope =
      this.context.kind === 'public'
        ? { kind: 'public' as const }
        : { kind: 'organization' as const, organizationId: this.context.organizationId }
    const document = { releaseId, scope, observations }
    return deepFreeze({ ...document, contentHash: await hash(document) })
  }
}
