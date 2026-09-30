import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import type { PgliteDatabase } from 'drizzle-orm/pglite'
import type { ModelCatalogRepository } from '@/application/ports/model-catalog-repository'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import type { CurrentCatalogMetadataReader } from '@/application/platform/ports/catalog-metadata'
import type { SqlExecutor } from '@/infrastructure/db/database-health'
import { DbCatalogMetadata } from './db-catalog-metadata'
import { DbModelCatalogRepository } from './db-model-catalog-repository'
import { DbReferenceDataRepository } from './db-reference-data-repository'
import type { CatalogReadContext } from '@/application/platform/ports/catalog-metadata'
import type { CatalogPublicationReader } from '@/application/platform/ports/catalog-publications'
import { ReadPublishedCatalog } from '@/application/platform/catalog/read-published-catalog'
import type { PublishedBenchmarkReader } from '@/application/platform/ports/published-benchmarks'
import { DbCatalogPublicationRepository } from './db-catalog-publication-repository'
import type { PublishedGpuPriceReader } from '@/application/platform/ports/published-gpu-prices'
import { DbPublishedBenchmarkReader } from './published-benchmark-reader'
import { DbPublishedGpuPriceReader } from './published-gpu-price-reader'

type CatalogDatabase = NodePgDatabase | PgliteDatabase

export interface CatalogRepositories {
  readonly referenceData: ReferenceDataRepository
  readonly modelCatalogs: ModelCatalogRepository
  readonly metadata: CurrentCatalogMetadataReader
  readonly publications: CatalogPublicationReader
  readonly readPublishedCatalog: ReadPublishedCatalog
  /** 공개 발행한 성능 곡선이다. 조회 범위와 관계없이 공개 릴리스의 곡선만 반환한다. */
  readonly publishedBenchmarks: PublishedBenchmarkReader
  /** 공개 발행한 GPU 시간 가격이다(2D 7-3). 조회 범위와 관계없이 공개 릴리스의 가격만 반환한다. */
  readonly publishedGpuPrices: PublishedGpuPriceReader
}

/** 서버 구성 루트가 DB 설정에 따라 기준정보 저장소 2개를 함께 선택한다. */
export function selectCatalogRepositories(
  database: SqlExecutor | null,
  context: CatalogReadContext = { kind: 'public' },
): CatalogRepositories | null {
  if (
    database === null ||
    !('transaction' in database) ||
    typeof database.transaction !== 'function'
  ) {
    return null
  }
  const catalogDatabase = database as CatalogDatabase
  const publications = new DbCatalogPublicationRepository(catalogDatabase, context)
  return Object.freeze({
    referenceData: new DbReferenceDataRepository(catalogDatabase, undefined, context),
    modelCatalogs: new DbModelCatalogRepository(catalogDatabase, context),
    metadata: new DbCatalogMetadata(catalogDatabase, context),
    publications,
    readPublishedCatalog: new ReadPublishedCatalog(publications),
    publishedBenchmarks: new DbPublishedBenchmarkReader(catalogDatabase),
    publishedGpuPrices: new DbPublishedGpuPriceReader(catalogDatabase),
  })
}
