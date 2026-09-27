import { sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import type { PgliteDatabase } from 'drizzle-orm/pglite'
import { ApplicationError } from '@/application/errors'
import type { ModelCatalogRepository } from '@/application/ports/model-catalog-repository'
import type { ModelCatalog } from '@/application/reference-data/model-catalog'
import { JsonModelCatalogRepository } from '@/infrastructure/reference-data/json-model-catalog-repository'

type CatalogDatabase = NodePgDatabase | PgliteDatabase

interface CatalogRow {
  readonly content: unknown
  readonly content_hash: string
}

/** 2A 모델 목록 포트를 구현하며, 같은 내용 해시의 원문은 프로세스에서 한 번만 변환한다. */
export class DbModelCatalogRepository implements ModelCatalogRepository {
  private readonly parsedByHash = new Map<string, Promise<ModelCatalog>>()

  constructor(private readonly database: CatalogDatabase) {}

  async getCatalog(releaseId: string): Promise<ModelCatalog> {
    const result = await this.database.execute(sql`
      select content, content_hash
        from model_catalogs
       where release_id = ${releaseId}
    `)
    const row = result.rows[0] as CatalogRow | undefined
    if (row === undefined) {
      throw new ApplicationError('RELEASE_NOT_FOUND', `모델 목록이 없는 릴리스다: ${releaseId}`)
    }
    const cached = this.parsedByHash.get(row.content_hash)
    if (cached !== undefined) {
      return cached
    }
    const parsed = new JsonModelCatalogRepository({
      [releaseId]: async () => row.content,
    }).getCatalog(releaseId)
    this.parsedByHash.set(row.content_hash, parsed)
    try {
      return await parsed
    } catch (error) {
      this.parsedByHash.delete(row.content_hash)
      throw error
    }
  }
}
