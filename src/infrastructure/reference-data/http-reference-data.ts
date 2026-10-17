import { ApplicationError } from '@/application/errors'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import type { Hasher } from '@/application/ports/hasher'
import type { ModelCatalogRepository } from '@/application/ports/model-catalog-repository'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import type { ModelCatalog } from '@/application/reference-data/model-catalog'
import type {
  ReferenceRelease,
  ReleaseSummary,
} from '@/application/reference-data/reference-release'
import {
  JsonModelCatalogRepository,
  withFrozenModelAliases,
} from '@/infrastructure/reference-data/json-model-catalog-repository'
import { parseReferenceRelease } from '@/infrastructure/reference-data/json-reference-data-repository'
import { parsePriceObservations } from './price-observation-schema'

/** 같은 출처의 API 경로를 GET으로 읽고 상태와 JSON 본문을 반환한다. 네트워크 오류는 예외로 전달한다. */
export type JsonFetcher = (
  path: string,
) => Promise<{ readonly status: number; readonly body: unknown }>

/** 현재 공개 버전과 현재 자료 묶음을 함께 반환하는 A2 경로다. 새 견적의 기본값만 이 경로를 조회한다. */
export const CURRENT_CATALOG_PATH = '/api/catalog/current'

/** 같은 출처의 fetch로 JSON을 읽는다. 공개 기준정보 조회는 로그인 토큰을 보내지 않는다. */
export const sameOriginJsonFetcher: JsonFetcher = async (path) => {
  const response = await fetch(path, { headers: { Accept: 'application/json' } })
  return { status: response.status, body: await response.json().catch(() => null) }
}

export interface HttpReferenceDataOptions {
  readonly assertCurrentRights?: (releaseId: string) => Promise<void>
  readonly fetchJson: JsonFetcher
  readonly hasher: Hasher
  /** 조회 장애 때 같은 ID만 대체하는 번들 저장소다. 다른 ID를 묵시적으로 사용하지 않는다. */
  readonly fallback?: {
    readonly referenceData: ReferenceDataRepository
    readonly catalogs: ModelCatalogRepository
  }
  /** 현재 조직이다. 공개 자료에 없는 버전은 이 조직의 계약 자료(P15)에서 읽는다. */
  readonly organizationId?: () => string | null
  /** 파싱한 버전의 최대 보관 수다. 기본값은 32개다. */
  readonly maxEntries?: number
}

interface ReleaseEntry {
  readonly release: ReferenceRelease
  readonly catalog: () => Promise<ModelCatalog>
}

interface ReleaseDataBody {
  readonly modelRevisions?: unknown
  readonly modelAliases?: unknown
  readonly releaseId?: unknown
  readonly releaseDocument?: unknown
  readonly modelCatalogDocument?: unknown
  readonly manifest?: {
    readonly schemaVersion?: unknown
    readonly modelRevisionIds?: unknown
    readonly referenceRevisionIds?: unknown
  }
  readonly contentHashes?: {
    readonly release?: unknown
    readonly catalog?: unknown
    readonly manifest?: unknown
    readonly modelAliases?: unknown
    readonly modelRevisions?: unknown
  }
}

/** P1 목록의 항목이다. 철회한 버전은 withdrawal에 대체 버전을 기록한다. */
interface ReleaseListItem {
  readonly releaseId: string
  readonly title: string
  readonly publishedAt?: string
  readonly withdrawal?: { readonly replacementReleaseId: string } | null
}

const unavailable = () =>
  new ApplicationError('REFERENCE_DATA_UNAVAILABLE', '가격 버전 자료를 불러오지 못했다.')
const invalid = () =>
  new ApplicationError('REFERENCE_DATA_INVALID', '가격 버전 자료의 ID나 해시가 기록과 다르다.')

/**
 * 발행한 가격 버전을 HTTP(P2·P15)로 읽는 기준정보 저장소다(2C 단계 3). 응답의 릴리스 ID와 원문·모델 목록의 정규
 * 해시를 확인한 뒤 파싱하고, 같은 범위·ID의 결과를 최대 개수까지 보관한다. 계산은 명시한 ID만 읽고 현재 버전을
 * 다시 조회하지 않는다. 조회 장애 때는 같은 ID의 번들만 대체하고, 다른 ID를 묵시적으로 사용하지 않는다.
 */
export class HttpReferenceData implements ReferenceDataRepository, ModelCatalogRepository {
  private readonly entries = new Map<string, Promise<ReleaseEntry>>()
  private readonly maxEntries: number

  constructor(private readonly options: HttpReferenceDataOptions) {
    this.maxEntries = options.maxEntries ?? 32
  }

  async getRelease(releaseId: string): Promise<ReferenceRelease> {
    await this.options.assertCurrentRights?.(releaseId)
    try {
      return (await this.entry(releaseId)).release
    } catch (error) {
      if (!isUnavailable(error) || this.options.fallback === undefined) throw error
      return this.fallbackOrThrow(() => this.options.fallback!.referenceData.getRelease(releaseId))
    }
  }

  async getCatalog(releaseId: string): Promise<ModelCatalog> {
    await this.options.assertCurrentRights?.(releaseId)
    try {
      return await (await this.entry(releaseId)).catalog()
    } catch (error) {
      if (!isUnavailable(error) || this.options.fallback === undefined) throw error
      return this.fallbackOrThrow(() => this.options.fallback!.catalogs.getCatalog(releaseId))
    }
  }

  async listReleases(): Promise<readonly ReleaseSummary[]> {
    // 철회한 버전을 선택한 시나리오도 철회 상태와 대체 버전을 표시해야 하므로, 철회한 버전을 함께 조회한다.
    const response = await this.fetch(
      '/api/catalog/releases?limit=100&includeWithdrawn=true',
    ).catch(() => null)
    const items = (response?.body as { items?: unknown } | undefined)?.items
    if (response?.status !== 200 || !Array.isArray(items)) {
      if (this.options.fallback !== undefined)
        return this.options.fallback.referenceData.listReleases()
      throw unavailable()
    }
    return Object.freeze(
      items.map((item: ReleaseListItem) =>
        Object.freeze({
          releaseId: item.releaseId,
          title: item.title,
          priceAsOf: item.publishedAt?.slice(0, 10) ?? '',
          ...(item.withdrawal == null
            ? {}
            : { withdrawal: { replacementReleaseId: item.withdrawal.replacementReleaseId } }),
        }),
      ),
    )
  }

  /** 새 견적만 사용하는 현재 공개 버전이다. 조회 장애 때는 번들 기본값을 사용한다. */
  async getDefaultReleaseId(): Promise<string> {
    const response = await this.fetch(CURRENT_CATALOG_PATH).catch(() => null)
    const releaseId = (response?.body as { releaseId?: unknown } | undefined)?.releaseId
    if (response?.status === 200 && typeof releaseId === 'string') return releaseId
    if (this.options.fallback !== undefined)
      return this.options.fallback.referenceData.getDefaultReleaseId()
    throw unavailable()
  }

  private async fallbackOrThrow<T>(read: () => Promise<T>): Promise<T> {
    try {
      return await read()
    } catch (error) {
      if (error instanceof ApplicationError && error.code === 'RELEASE_NOT_FOUND')
        throw unavailable()
      throw error
    }
  }

  private entry(releaseId: string): Promise<ReleaseEntry> {
    const key = `${this.options.organizationId?.() ?? 'public'}:${releaseId}`
    const cached = this.entries.get(key)
    if (cached !== undefined) {
      this.entries.delete(key)
      this.entries.set(key, cached)
      return cached
    }
    const loading = this.load(releaseId)
    this.entries.set(key, loading)
    loading.catch(() => this.entries.delete(key))
    while (this.entries.size > this.maxEntries)
      this.entries.delete(this.entries.keys().next().value!)
    return loading
  }

  private async load(releaseId: string): Promise<ReleaseEntry> {
    const encoded = encodeURIComponent(releaseId)
    let response = await this.fetch(`/api/catalog/releases/${encoded}/data`)
    const organizationId = this.options.organizationId?.() ?? null
    if (response.status === 404 && organizationId !== null)
      response = await this.fetch(
        `/api/organizations/${encodeURIComponent(organizationId)}/contracts/${encoded}/data`,
      )
    if (response.status === 404)
      throw new ApplicationError('RELEASE_NOT_FOUND', `가격 버전이 없다: ${releaseId}`)
    if (response.status !== 200) throw unavailable()
    const body = response.body as ReleaseDataBody
    if (
      body?.releaseId !== releaseId ||
      body.contentHashes?.release !== (await this.hash(body.releaseDocument)) ||
      body.contentHashes?.catalog !== (await this.hash(body.modelCatalogDocument)) ||
      body.contentHashes?.manifest !== (await this.hash(body.manifest)) ||
      (body.manifest?.schemaVersion === 2
        ? !Array.isArray(body.modelAliases) ||
          body.contentHashes?.modelAliases !== (await this.hash(body.modelAliases))
        : body.modelAliases !== undefined)
    )
      throw invalid()
    const parsed = parseReferenceRelease(body.releaseDocument)
    let release = parsed
    if (body.manifest?.schemaVersion === 2) {
      const models = z
        .array(z.strictObject({ modelId: z.string().min(1).max(64), modelRevisionId: z.uuid() }))
        .safeParse(body.modelRevisions)
      const ids = body.manifest.modelRevisionIds
      if (
        !models.success ||
        !Array.isArray(ids) ||
        models.data.length !== ids.length ||
        new Set(models.data.map((row) => row.modelId)).size !== models.data.length ||
        new Set(models.data.map((row) => row.modelRevisionId)).size !== ids.length ||
        models.data.some((row) => !ids.includes(row.modelRevisionId)) ||
        body.contentHashes?.modelRevisions !== (await this.hash(body.modelRevisions))
      )
        throw invalid()
      release = deepFreeze({ ...parsed, modelRevisions: models.data })
    } else if (body.modelRevisions !== undefined) throw invalid()
    if (release.releaseId !== releaseId) throw invalid()
    const raw = body.modelCatalogDocument
    const catalog = new JsonModelCatalogRepository({ [releaseId]: async () => raw })
      .getCatalog(releaseId)
      .then((catalog) => withFrozenModelAliases(catalog, body.modelAliases))
    let enriched: Promise<ModelCatalog> | undefined
    const observedCatalog = () =>
      (enriched ??= catalog
        .then(async (frozen) => {
          // 예전 배포의 원문에는 가격 개정 참조가 없으며, 기존 목록을 그대로 읽는다.
          if (!Array.isArray(body.manifest?.referenceRevisionIds)) return frozen
          const scope = release.publication?.scope ?? { kind: 'public' as const }
          const path =
            scope.kind === 'public'
              ? `/api/catalog/releases/${encoded}/prices`
              : `/api/organizations/${encodeURIComponent(scope.organizationId)}/contracts/${encoded}/prices`
          const prices = await this.fetch(path)
          if (prices.status === 404) return frozen
          if (prices.status !== 200) throw unavailable()
          const data = await parsePriceObservations(
            prices.body,
            releaseId,
            scope,
            body.manifest.referenceRevisionIds,
            this.options.hasher,
          )
          return deepFreeze({ ...frozen, priceObservations: data.observations })
        })
        .catch((error) => {
          enriched = undefined
          throw error
        }))
    // 릴리스만 조회해도 보류 중인 목록의 거부를 처리한다. 목록 조회에는 원래 실패를 전달한다.
    void catalog.catch(() => {})
    return {
      release,
      catalog: observedCatalog,
    }
  }

  private async fetch(path: string) {
    try {
      return await this.options.fetchJson(path)
    } catch {
      throw unavailable()
    }
  }

  private hash(value: unknown): Promise<string> {
    return this.options.hasher.sha256Hex(canonicalJson(value ?? null))
  }
}

function isUnavailable(error: unknown): boolean {
  return error instanceof ApplicationError && error.code === 'REFERENCE_DATA_UNAVAILABLE'
}
