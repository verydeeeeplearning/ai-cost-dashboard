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

type CatalogDatabase = NodePgDatabase | PgliteDatabase
type ReleaseParser = (raw: unknown) => ReferenceRelease

interface ReleaseRow {
  readonly content: unknown
  readonly content_hash: string
}

interface SummaryRow {
  readonly id: string
  readonly title: string
  readonly price_as_of: string
}

/** 2A 조회 포트를 구현하며, 같은 내용 해시의 원문은 프로세스에서 한 번만 변환한다. */
export class DbReferenceDataRepository implements ReferenceDataRepository {
  private readonly parsedByHash = new Map<string, ReferenceRelease>()

  constructor(
    private readonly database: CatalogDatabase,
    private readonly parse: ReleaseParser = parseReferenceRelease,
  ) {}

  async getRelease(releaseId: string): Promise<ReferenceRelease> {
    const result = await this.database.execute(sql`
      select content, content_hash
        from reference_releases
       where id = ${releaseId} and status = 'published'
    `)
    const row = result.rows[0] as ReleaseRow | undefined
    if (row === undefined) {
      throw new ApplicationError('RELEASE_NOT_FOUND', `기준정보 릴리스가 없다: ${releaseId}`)
    }
    const cached = this.parsedByHash.get(row.content_hash)
    if (cached !== undefined) {
      return cached
    }
    const release = this.parse(row.content)
    if (release.releaseId !== releaseId) {
      throw new ApplicationError('REFERENCE_DATA_INVALID', '저장한 릴리스 ID와 원문의 ID가 다르다.')
    }
    this.parsedByHash.set(row.content_hash, release)
    return release
  }

  async listReleases(): Promise<readonly ReleaseSummary[]> {
    const result = await this.database.execute(sql`
      select id, title, price_as_of
        from reference_releases
       where status = 'published'
       order by loaded_at, id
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
      select id from reference_releases where is_default = true
    `)
    const row = result.rows[0] as { id: string } | undefined
    if (row === undefined) {
      throw new ApplicationError('RELEASE_NOT_FOUND', '기본 기준정보 릴리스가 없다.')
    }
    return row.id
  }
}
