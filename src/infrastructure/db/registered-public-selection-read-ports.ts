import 'server-only'
import { sql } from 'drizzle-orm'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { ModelPerformanceRepository } from '@/application/ports/model-performance-repository'
import { RegisteredPublicSelectionAdapter } from '@/infrastructure/enterprise/registered-public-selection-reader'
import { PublishedModelPerformanceRepository } from '@/infrastructure/reference-data/published-model-performance-repository'
import {
  ReleaseBenchmarkRepository,
  releaseIdOfSnapshot,
} from '@/infrastructure/reference-data/release-benchmark-snapshots'
import {
  ReleaseGpuPriceCatalogs,
  releaseIdOfGpuPriceCatalog,
} from '@/infrastructure/reference-data/release-gpu-price-catalogs'
import { createBundledGpuPriceRepository } from '@/infrastructure/reference-data/bundled-benchmarks'
import { JsonGpuPriceCatalogRepository } from '@/infrastructure/reference-data/json-gpu-price-catalog-repository'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { DbCatalogPublicationRepository } from './repositories/db-catalog-publication-repository'
import { DbModelCatalogRepository } from './repositories/db-model-catalog-repository'
import { DbPublishedPriceReader } from './repositories/published-price-reader'
import { DbPublishedBenchmarkReader } from './repositories/published-benchmark-reader'
import { DrizzleModelPerformancePublicationStore } from './repositories/model-performance-publication-store'
import type { PlatformDatabase } from './repositories/platform-database'

/** 공개 철회 writer와 같은 head를 잠그며 기존 발행 reader를 같은 DB snapshot에 연결합니다. */
export function createRegisteredPublicSelectionReadPorts(db: PlatformDatabase, locking = false) {
  const hasher = new NodeSha256Hasher()
  const publications = new DbCatalogPublicationRepository(db, { kind: 'public' })
  const prices = new DbPublishedPriceReader(db)
  const performances = new DrizzleModelPerformancePublicationStore(db)
  const publishedPerformance = new PublishedModelPerformanceRepository(performances)
  const publicRelease = async (releaseId: string) => {
    if (locking)
      await db.execute(
        sql`select scope_key from catalog_release_heads where scope_key='public' for share`,
      )
    const result = await db.execute(sql`select r.id from reference_releases r
      where r.id=${releaseId} and r.scope='public' and r.status='published'
        and not exists(select 1 from catalog_release_withdrawals w where w.release_id=r.id)`)
    if (result.rows.length === 0) throw new PlatformError('NOT_FOUND')
    const data = await publications.readData(releaseId)
    const fixed = await prices.releasePrices(releaseId, [
      'input_token',
      'output_token',
      'cache_read',
      'cache_write',
      'gpu_hour',
    ])
    if (!fixed) throw new PlatformError('NOT_FOUND')
    return {
      hash: await hasher.sha256Hex(canonicalJson(data.contentHashes)),
      asOf: fixed.publishedAt.slice(0, 10),
      prices: fixed.prices,
    }
  }
  const modelPerformance: ModelPerformanceRepository = {
    getSnapshot: async (snapshotId) => {
      if (!snapshotId) throw new PlatformError('NOT_FOUND')
      const found = await performances.locate(snapshotId)
      if (found !== null) {
        if (found.scope.kind !== 'public') throw new PlatformError('NOT_FOUND')
        const publication = await performances.find(found.scope, found.publicationId)
        if (!publication) throw new PlatformError('NOT_FOUND')
        if (locking) await performances.head(found.scope, publication.sourceId, true)
      }
      return publishedPerformance.getSnapshot(snapshotId)
    },
  }
  const benchmarks = new ReleaseBenchmarkRepository({
    reader: new DbPublishedBenchmarkReader(db),
    hasher,
  })
  const gpuPrices = new ReleaseGpuPriceCatalogs({ reader: prices })
  return new RegisteredPublicSelectionAdapter({
    modelPerformance,
    modelCatalogs: new DbModelCatalogRepository(db, { kind: 'public' }),
    hasher,
    publicRelease,
    benchmarks: {
      getSnapshot: async (snapshotId) => {
        if (!snapshotId) throw new PlatformError('NOT_FOUND')
        const releaseId = releaseIdOfSnapshot(snapshotId)
        if (releaseId) await publicRelease(releaseId)
        return benchmarks.getSnapshot(snapshotId)
      },
      getSummary: (snapshotId) => benchmarks.getSummary(snapshotId),
    },
    gpuCatalog: async (catalogId) => {
      const releaseId = releaseIdOfGpuPriceCatalog(catalogId)
      if (releaseId) {
        await publicRelease(releaseId)
        const document = await gpuPrices.document(catalogId)
        if (!document) throw new PlatformError('NOT_FOUND')
        return new JsonGpuPriceCatalogRepository(async () => document).getCatalog()
      }
      const bundled = await createBundledGpuPriceRepository().getCatalog()
      if (bundled.catalogId !== catalogId) throw new PlatformError('NOT_FOUND')
      return bundled
    },
  })
}
