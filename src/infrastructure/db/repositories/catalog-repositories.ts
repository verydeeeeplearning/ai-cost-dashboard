import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import type { PgliteDatabase } from 'drizzle-orm/pglite'
import type { ModelCatalogRepository } from '@/application/ports/model-catalog-repository'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import type { SqlExecutor } from '@/infrastructure/db/database-health'
import { DbModelCatalogRepository } from './db-model-catalog-repository'
import { DbReferenceDataRepository } from './db-reference-data-repository'

type CatalogDatabase = NodePgDatabase | PgliteDatabase

export interface CatalogRepositories {
  readonly referenceData: ReferenceDataRepository
  readonly modelCatalogs: ModelCatalogRepository
}

/** 서버 구성 루트가 DB 설정에 따라 기준정보 저장소 2개를 함께 선택한다. */
export function selectCatalogRepositories(
  database: SqlExecutor | null,
): CatalogRepositories | null {
  if (
    database === null ||
    !('transaction' in database) ||
    typeof database.transaction !== 'function'
  ) {
    return null
  }
  const catalogDatabase = database as CatalogDatabase
  return Object.freeze({
    referenceData: new DbReferenceDataRepository(catalogDatabase),
    modelCatalogs: new DbModelCatalogRepository(catalogDatabase),
  })
}
