import { sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import type { PgliteDatabase } from 'drizzle-orm/pglite'
import { ApplicationError } from '@/application/errors'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import type { ModelCatalogRepository } from '@/application/ports/model-catalog-repository'
import type { ModelCatalog } from '@/application/reference-data/model-catalog'
import {
  JsonModelCatalogRepository,
  withFrozenModelAliases,
} from '@/infrastructure/reference-data/json-model-catalog-repository'
import type { CatalogReadContext } from '@/application/platform/ports/catalog-metadata'
import { catalogScopeKey, catalogScopeFilter } from './catalog-scope'
import { DbCatalogPublicationRepository } from './db-catalog-publication-repository'

type CatalogDatabase = NodePgDatabase | PgliteDatabase

interface CatalogRow {
  readonly content: unknown
  readonly content_hash: string
  readonly release_version: string
  readonly identity_version: string | null
}

/** 2A 모델 목록 포트를 구현하며, 같은 내용 해시의 원문은 프로세스에서 한 번만 변환한다. */
export class DbModelCatalogRepository implements ModelCatalogRepository {
  private readonly parsedByHash = new Map<string, Promise<ModelCatalog>>()
  private readonly context: CatalogReadContext
  private readonly publications: DbCatalogPublicationRepository

  constructor(
    private readonly database: CatalogDatabase,
    context: CatalogReadContext = { kind: 'public' },
  ) {
    this.context = Object.freeze({ ...context })
    this.publications = new DbCatalogPublicationRepository(database, this.context)
  }

  async getCatalog(releaseId: string): Promise<ModelCatalog> {
    const result = await this.database.execute(sql`
      select c.content, c.content_hash, r.content->>'schemaVersion' as release_version,
        (select m.manifest->>'schemaVersion' from catalog_release_manifests m where m.release_id=r.id) as identity_version
        from model_catalogs c join reference_releases r on r.id=c.release_id
       where c.release_id = ${releaseId} and r.status='published' and ${catalogScopeFilter(this.context, 'r')}
    `)
    const row = result.rows[0] as CatalogRow | undefined
    if (row === undefined) {
      throw new ApplicationError('RELEASE_NOT_FOUND', `모델 목록이 없는 릴리스다: ${releaseId}`)
    }
    const published =
      row.release_version === '3' || row.identity_version === '2'
        ? await this.publications.readData(releaseId)
        : null
    const key = catalogScopeKey(this.context) + ':' + releaseId + ':' + row.content_hash
    const cached = this.parsedByHash.get(key)
    if (cached !== undefined) {
      return cached
    }
    const parsed = new JsonModelCatalogRepository({
      [releaseId]: async () => row.content,
    })
      .getCatalog(releaseId)
      .then(async (catalog) =>
        deepFreeze({
          ...withFrozenModelAliases(catalog, published?.modelAliases),
          ...(published === null
            ? {}
            : {
                priceObservations: (await this.publications.readPriceObservations(releaseId))
                  .observations,
              }),
        }),
      )
    this.parsedByHash.set(key, parsed)
    try {
      return await parsed
    } catch (error) {
      this.parsedByHash.delete(key)
      throw error
    }
  }
}
