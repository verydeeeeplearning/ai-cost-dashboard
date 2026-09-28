import { sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import type { PgliteDatabase } from 'drizzle-orm/pglite'
import { ApplicationError } from '@/application/errors'
import type {
  CatalogMetadata,
  CurrentCatalogMetadataReader,
  CatalogReadContext,
} from '@/application/platform/ports/catalog-metadata'
import { catalogScopeFilter, catalogScopeKey } from './catalog-scope'

type CatalogDatabase = NodePgDatabase | PgliteDatabase

interface MetadataRow {
  readonly id: string
  readonly scope: 'public' | 'organization'
  readonly status: 'published'
  readonly content_hash: string
  readonly loaded_at: Date | string
}

/** 기준정보 API가 원문과 함께 반환할 DB 열을 읽는다. */
export class DbCatalogMetadata implements CurrentCatalogMetadataReader {
  private readonly context: CatalogReadContext
  constructor(
    private readonly database: CatalogDatabase,
    context: CatalogReadContext = { kind: 'public' },
  ) {
    this.context = Object.freeze({ ...context })
  }

  async get(releaseId: string): Promise<CatalogMetadata> {
    const result = await this.database.execute(sql`
      select r.id, r.scope, r.status, r.content_hash, r.loaded_at
        from reference_releases r
       where r.id = ${releaseId} and r.status = 'published' and ${catalogScopeFilter(this.context, 'r')}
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

  async getCurrent(): Promise<CatalogMetadata & { readonly generation: number }> {
    const result = await this.database.execute(sql`
      select r.id,r.scope,r.status,r.content_hash,r.loaded_at,h.generation
      from catalog_release_heads h join reference_releases r on r.id=h.current_release_id
      where h.scope_key=${catalogScopeKey(this.context)} and r.status='published'
        and ${catalogScopeFilter(this.context, 'r')}
    `)
    const row = result.rows[0] as (MetadataRow & { generation: number }) | undefined
    if (row === undefined) throw new ApplicationError('RELEASE_NOT_FOUND', '현재 발행 자료가 없다.')
    return {
      releaseId: row.id,
      scope: row.scope,
      status: row.status,
      contentHash: row.content_hash,
      loadedAt: new Date(row.loaded_at).toISOString(),
      generation: row.generation,
    }
  }
}
