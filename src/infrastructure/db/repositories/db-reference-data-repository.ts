import { sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import type { PgliteDatabase } from 'drizzle-orm/pglite'
import { ApplicationError } from '@/application/errors'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import type {
  ReferenceRelease,
  ReleaseSummary,
} from '@/application/reference-data/reference-release'
import { parseReferenceRelease } from '@/infrastructure/reference-data/json-reference-data-repository'
import type { CatalogReadContext } from '@/application/platform/ports/catalog-metadata'
import { catalogScopeKey, catalogScopeFilter } from './catalog-scope'
import { DbCatalogPublicationRepository } from './db-catalog-publication-repository'

type CatalogDatabase = NodePgDatabase | PgliteDatabase
type ReleaseParser = (raw: unknown) => ReferenceRelease

interface ReleaseRow {
  readonly content: unknown
  readonly content_hash: string
  readonly identity_version: string | null
}

interface SummaryRow {
  readonly id: string
  readonly title: string
  readonly price_as_of: string
}

/** 2A 조회 포트를 구현하며, 같은 내용 해시의 원문은 프로세스에서 한 번만 변환한다. */
export class DbReferenceDataRepository implements ReferenceDataRepository {
  private readonly parsedByHash = new Map<string, ReferenceRelease>()
  private readonly context: CatalogReadContext
  private readonly publications: DbCatalogPublicationRepository

  constructor(
    private readonly database: CatalogDatabase,
    private readonly parse: ReleaseParser = parseReferenceRelease,
    context: CatalogReadContext = { kind: 'public' },
  ) {
    this.context = Object.freeze({ ...context })
    this.publications = new DbCatalogPublicationRepository(database, this.context)
  }

  async getRelease(releaseId: string): Promise<ReferenceRelease> {
    const result = await this.database.execute(sql`
      select r.content, r.content_hash,
        (select m.manifest->>'schemaVersion' from catalog_release_manifests m where m.release_id=r.id) as identity_version
        from reference_releases r
       where r.id = ${releaseId} and r.status = 'published' and ${catalogScopeFilter(this.context, 'r')}
    `)
    const row = result.rows[0] as ReleaseRow | undefined
    if (row === undefined) {
      throw new ApplicationError('RELEASE_NOT_FOUND', `기준정보 릴리스가 없다: ${releaseId}`)
    }
    const published =
      (row.content !== null &&
        typeof row.content === 'object' &&
        'schemaVersion' in row.content &&
        row.content.schemaVersion === 3) ||
      row.identity_version === '2'
        ? await this.publications.readData(releaseId)
        : null
    const key = catalogScopeKey(this.context) + ':' + releaseId + ':' + row.content_hash
    const cached = this.parsedByHash.get(key)
    if (cached !== undefined) {
      return cached
    }
    const parsed = this.parse(row.content)
    const release =
      published?.modelRevisions === undefined
        ? parsed
        : Object.freeze({ ...parsed, modelRevisions: published.modelRevisions })
    if (release.releaseId !== releaseId) {
      throw new ApplicationError('REFERENCE_DATA_INVALID', '저장한 릴리스 ID와 원문의 ID가 다르다.')
    }
    this.parsedByHash.set(key, release)
    return release
  }

  async listReleases(): Promise<readonly ReleaseSummary[]> {
    const result = await this.database.execute(sql`
      select r.id, r.title, r.price_as_of
        from reference_releases r
       where r.status = 'published' and ${catalogScopeFilter(this.context, 'r')}
       order by r.loaded_at, r.id
    `)
    return Object.freeze(
      result.rows.map((row) => {
        const summary = row as unknown as SummaryRow
        return Object.freeze({
          releaseId: summary.id,
          title: summary.title,
          priceAsOf: summary.price_as_of,
        })
      }),
    )
  }

  async getDefaultReleaseId(): Promise<string> {
    const result = await this.database.execute(sql`
      select r.id from catalog_release_heads h join reference_releases r on r.id=h.current_release_id
       where h.scope_key=${catalogScopeKey(this.context)} and ${catalogScopeFilter(this.context, 'r')}
    `)
    const row = result.rows[0] as { id: string } | undefined
    if (row === undefined) {
      throw new ApplicationError('RELEASE_NOT_FOUND', '기본 기준정보 릴리스가 없다.')
    }
    return row.id
  }
}
