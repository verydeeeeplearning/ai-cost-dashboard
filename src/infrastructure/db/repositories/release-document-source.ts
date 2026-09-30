import { sql } from 'drizzle-orm'
import type { ReleaseDocumentSource } from '@/application/platform/ports/release-compiler'
import type { PlatformDatabase } from './platform-database'

/** 적재·발행한 릴리스와 모델 목록의 원문을 DB에서 읽는다. 범위 권한은 호출하는 유스케이스가 먼저 확인한다. */
export class DbReleaseDocumentSource implements ReleaseDocumentSource {
  constructor(private readonly database: PlatformDatabase) {}

  async read(
    releaseId: string,
  ): Promise<{ readonly releaseDocument: unknown; readonly modelCatalogDocument: unknown } | null> {
    const result = await this.database.execute(sql`select r.content as release, c.content as catalog
      from reference_releases r join model_catalogs c on c.release_id=r.id where r.id=${releaseId}`)
    const row = result.rows[0] as { release: unknown; catalog: unknown } | undefined
    return row === undefined
      ? null
      : { releaseDocument: row.release, modelCatalogDocument: row.catalog }
  }
}
