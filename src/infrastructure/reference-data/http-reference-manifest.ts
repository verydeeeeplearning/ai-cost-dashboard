import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { ApplicationError } from '@/application/errors'
import type { Hasher } from '@/application/ports/hasher'
import type {
  CurrentDataIds,
  CurrentDataRepository,
} from '@/application/ports/current-data-repository'
import type { PublishedDataManifest } from '@/domain/reference-data/published-data-manifest'
import { publishedDataManifestSchema } from '@/infrastructure/persistence/published-data-contract-schema'
import type { JsonFetcher } from './http-reference-data'

const currentIds = z.object({
  priceReleaseId: z.string().min(1),
  benchmarkSnapshotId: z.string().min(1),
  gpuPriceCatalogId: z.string().min(1),
  modelPerformanceSnapshotId: z.string().nullable(),
})
/** 조회한 묶음은 계산에서 구체 개정으로 사용하며 명시적 새 확인에서만 바꿉니다. */
export class HttpReferenceManifest {
  private loading: Promise<PublishedDataManifest | null> | null = null
  private configured = false
  private readonly snapshots = new Map<string, PublishedDataManifest>()
  private syncStatus: Pick<CurrentDataIds, 'offline' | 'syncedAt' | 'lastCheckedAt'> = {}
  get hasPublishedData() {
    return this.snapshots.size > 0
  }
  get requiresPublishedData() {
    return this.configured || this.hasPublishedData
  }
  constructor(
    private readonly fetchJson: JsonFetcher,
    private readonly hasher: Hasher,
  ) {}
  current() {
    return (this.loading ??= this.load())
  }
  refresh() {
    this.loading = this.load()
    return this.loading
  }
  private async load(): Promise<PublishedDataManifest | null> {
    let result
    try {
      result = await this.fetchJson('/api/reference-data/current')
    } catch {
      if (this.snapshots.size > 0)
        throw new ApplicationError(
          'REFERENCE_DATA_UNAVAILABLE',
          '기존 묶음을 유지하고 현재 이용 상태를 다시 확인해야 합니다.',
        )
      return null
    }
    if ([404, 503].includes(result.status) && this.snapshots.size === 0) return null
    if (result.status !== 200)
      throw new ApplicationError(
        'REFERENCE_DATA_UNAVAILABLE',
        '공개 자료의 현재 이용 상태를 확인해야 합니다.',
      )
    const envelope = result.body as { data?: unknown }
    this.configured = true
    const body = (envelope?.data ?? result.body) as {
      manifest?: unknown
      offline?: boolean
      syncedAt?: string | null
      lastCheckedAt?: string | null
    }
    if (body.manifest === null) {
      if (this.snapshots.size > 0)
        throw new ApplicationError(
          'REFERENCE_DATA_UNAVAILABLE',
          '기존 공개 묶음의 현재 상태를 확인해야 합니다.',
        )
      return null
    }
    const manifest = publishedDataManifestSchema.parse(body.manifest)
    const { contentHash, ...value } = manifest
    if ((await this.hasher.sha256Hex(canonicalJson(value))) !== contentHash)
      throw new ApplicationError('REFERENCE_DATA_INVALID', '자료 묶음 해시가 다릅니다.')
    if (new Set(manifest.assets.map((asset) => asset.key)).size !== manifest.assets.length)
      throw new ApplicationError('REFERENCE_DATA_INVALID', '자료 키가 중복됩니다.')
    for (const asset of manifest.assets)
      if ((await this.hasher.sha256Hex(canonicalJson(asset.content))) !== asset.contentHash)
        throw new ApplicationError('REFERENCE_DATA_INVALID', '자료 내용 해시가 다릅니다.')
    this.syncStatus =
      body.offline === undefined
        ? {}
        : {
            offline: body.offline === true,
            syncedAt: body.syncedAt ?? null,
            lastCheckedAt: body.lastCheckedAt ?? null,
          }
    this.snapshots.set(manifest.snapshotId, manifest)
    if (this.snapshots.size > 32) this.snapshots.delete(this.snapshots.keys().next().value!)
    return manifest
  }
  async ids(refresh = false): Promise<CurrentDataIds | null> {
    const manifest = await (refresh ? this.refresh() : this.current())
    const catalog = manifest?.assets.find((asset) => asset.key === 'catalog')
    if (manifest && !catalog)
      throw new ApplicationError(
        'REFERENCE_DATA_UNAVAILABLE',
        '현재 묶음에 사용할 수 있는 가격 자료가 없습니다.',
      )
    if (!catalog || typeof catalog.content !== 'object' || catalog.content === null) return null
    const ids = currentIds.parse((catalog.content as Record<string, unknown>).currentDataIds)
    const performance = manifest?.assets.find(
      (asset) => asset.sourceKey === 'epoch-model-performance',
    )
    return {
      ...ids,
      modelPerformanceSnapshotId: performance?.revisionId ?? ids.modelPerformanceSnapshotId,
      referenceDataSnapshotId: manifest!.snapshotId,
      ...this.syncStatus,
      ...(manifest?.assets.find((asset) => asset.key === 'fx:USD:KRW')
        ? {
            exchangeRateRevisionId: manifest.assets.find((asset) => asset.key === 'fx:USD:KRW')!
              .revisionId,
          }
        : {}),
    }
  }
  private async assertReadable(snapshot: PublishedDataManifest) {
    const result = await this.fetchJson(
      `/api/reference-data/snapshots/${encodeURIComponent(snapshot.snapshotId)}`,
    )
    const body = result.body as {
      data?: { manifest?: { contentHash?: string } }
      manifest?: { contentHash?: string }
    }
    if (
      result.status !== 200 ||
      (body.data?.manifest ?? body.manifest)?.contentHash !== snapshot.contentHash
    )
      throw new ApplicationError(
        'REFERENCE_DATA_UNAVAILABLE',
        '고정한 공개 자료의 현재 이용 상태를 확인해야 합니다.',
      )
  }
  async assertReleaseReadable(releaseId: string) {
    const current = await this.current()
    if (!current && this.configured)
      throw new ApplicationError(
        'REFERENCE_DATA_UNAVAILABLE',
        '첫 공개 자료 묶음의 발행을 기다립니다.',
      )
    if (current && !current.assets.some((asset) => asset.kind === 'catalog'))
      throw new ApplicationError(
        'REFERENCE_DATA_UNAVAILABLE',
        '현재 묶음의 가격 이용 상태를 확인해야 합니다.',
      )
    const snapshot = [...this.snapshots.values()]
      .reverse()
      .find((item) =>
        item.assets.some((asset) => asset.key === 'catalog' && asset.revisionId === releaseId),
      )
    if (snapshot) await this.assertReadable(snapshot)
  }
  readonly fetch: JsonFetcher = async (path) => {
    const manifest = await this.current()
    if (!manifest) {
      if (this.configured)
        throw new ApplicationError(
          'REFERENCE_DATA_UNAVAILABLE',
          '첫 공개 자료 묶음의 발행을 기다립니다.',
        )
      return this.fetchJson(path)
    }
    await this.assertReadable(manifest)
    if (path === '/api/model-performance/current')
      return {
        status: 200,
        body: {
          scope: { kind: 'public' },
          heads: manifest.assets
            .filter((asset) => asset.kind === 'model_performance')
            .flatMap((asset) => {
              const source = (asset.content as { source?: { sourceId?: string } }).source
              return source?.sourceId
                ? [
                    {
                      sourceId: source.sourceId,
                      snapshotId: asset.revisionId,
                      connectorType: asset.sourceKey,
                    },
                  ]
                : []
            }),
        },
      }
    if (path === '/api/exchange-rates?from=USD&to=KRW&limit=10') {
      const asset = manifest.assets.find((item) => item.key === 'fx:USD:KRW')
      if (!asset) return { status: 200, body: { items: [] } }
      if (asset)
        return {
          status: 200,
          body: {
            items: [
              {
                ...(asset.content as Record<string, unknown>),
                revisionId: asset.revisionId,
                scope: 'public',
                createdAt: asset.times.publishedAt,
                stale: false,
              },
            ],
          },
        }
    }
    if (path === '/api/catalog/current') {
      const ids = await this.ids()
      if (ids) return { status: 200, body: { releaseId: ids.priceReleaseId, data: ids } }
    }
    for (const snapshot of [...this.snapshots.values()].reverse()) {
      if (snapshot.snapshotId !== manifest.snapshotId) await this.assertReadable(snapshot)
      for (const asset of snapshot.assets.filter((item) => item.kind === 'model_performance')) {
        const snapshotPath = `/api/model-performance/snapshots/${encodeURIComponent(asset.revisionId)}`
        if (path === snapshotPath) return { status: 200, body: asset.content }
        if (path === `${snapshotPath}/status`)
          return {
            status: 200,
            body: {
              snapshotId: asset.revisionId,
              scope: { kind: 'public' },
              current: manifest.assets.some((item) => item.revisionId === asset.revisionId),
              withdrawal: null,
            },
          }
      }
      const catalog = snapshot.assets.find((asset) => asset.key === 'catalog')
      if (catalog && catalog.content !== null && typeof catalog.content === 'object') {
        const content = catalog.content as Record<string, unknown>
        const releasePath = `/api/catalog/releases/${encodeURIComponent(catalog.revisionId)}`
        if (path === `${releasePath}/data`) return { status: 200, body: content }
        if (path === `${releasePath}/prices` && content.priceObservations)
          return { status: 200, body: content.priceObservations }
        const ids = currentIds.parse(content.currentDataIds)
        if (
          path === `/api/benchmarks/snapshots/${encodeURIComponent(ids.benchmarkSnapshotId)}` &&
          content.benchmarkDocument
        )
          return { status: 200, body: content.benchmarkDocument }
        if (
          path === `/api/gpu-prices/${encodeURIComponent(ids.gpuPriceCatalogId)}` &&
          content.gpuDocument
        )
          return { status: 200, body: content.gpuDocument }
      }
    }
    return this.fetchJson(path)
  }
}

export class ManifestCurrentDataRepository implements CurrentDataRepository {
  constructor(
    private readonly manifests: HttpReferenceManifest,
    private readonly fallback: CurrentDataRepository,
  ) {}
  async getCurrent() {
    return (await this.manifests.ids(true)) ?? this.fallback.getCurrent()
  }
}
