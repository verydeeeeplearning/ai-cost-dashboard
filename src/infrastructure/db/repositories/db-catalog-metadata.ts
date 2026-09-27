import { sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import type { PgliteDatabase } from 'drizzle-orm/pglite'
import { ApplicationError } from '@/application/errors'
import type {
  CatalogMetadata,
  CatalogMetadataReader,
} from '@/application/platform/ports/catalog-metadata'

type CatalogDatabase = NodePgDatabase | PgliteDatabase

interface MetadataRow {
  readonly id: string
  readonly scope: 'public' | 'organization'
  readonly status: 'published'
  readonly content_hash: string
  readonly loaded_at: Date | string
}

/** 기준정보 API가 원문과 함께 반환할 DB 열을 읽는다. */
export class DbCatalogMetadata implements CatalogMetadataReader {
  constructor(private readonly database: CatalogDatabase) {}

  async get(releaseId: string): Promise<CatalogMetadata> {
    const result = await this.database.execute(sql`
      select id, scope, status, content_hash, loaded_at
        from reference_releases
       where id = ${releaseId} and status = 'published'
    `)
    const row = result.rows[0] as MetadataRow | undefined
    if (row === undefined) {
      throw new ApplicationError('RELEASE_NOT_FOUND', `기준정보 릴리스가 없다: ${releaseId}`)
    }
    return {
      releaseId: row.id,
      scope: row.scope,
      status: row.status,
      contentHash: row.content_hash,
      loadedAt: new Date(row.loaded_at).toISOString(),
    }
  }
}
