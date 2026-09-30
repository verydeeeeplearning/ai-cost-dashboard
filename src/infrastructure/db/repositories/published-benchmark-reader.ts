import 'server-only'
import { sql } from 'drizzle-orm'
import type {
  BenchmarkCurveFilter,
  PublishedBenchmarkReader,
} from '@/application/platform/ports/published-benchmarks'
import type { ThroughputRevision } from '@/domain/platform/benchmarks/throughput-revision'
import { decodePageCursor, encodePageCursor } from './page-cursor'
import type { PlatformDatabase } from './platform-database'

interface CurveRow {
  id: string
  content_hash: string
  payload: Omit<ThroughputRevision, 'id' | 'contentHash'>
}
const curveOf = (row: CurveRow): ThroughputRevision => ({
  ...row.payload,
  id: row.id,
  contentHash: row.content_hash,
})

/** 공개 범위의 발행 릴리스다. 철회한 릴리스도 과거 결과 조회를 위해 포함한다. */
const publicRelease = (releaseId: string) =>
  sql`exists (select 1 from reference_releases rr where rr.id=${releaseId} and rr.scope='public')`

const isoOf = (value: unknown) =>
  value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString()

/**
 * 공개 발행한 성능 곡선의 DB 읽기다(UC25, UC26). 공개 릴리스의 항목에 포함된 throughput 개정만 반환하고, 조직 범위
 * 릴리스와 항목에 연결하지 않은 개정은 반환하지 않는다.
 */
export class DbPublishedBenchmarkReader implements PublishedBenchmarkReader {
  constructor(private readonly database: PlatformDatabase) {}

  async currentPublicReleaseId(): Promise<string | null> {
    const result = await this.database.execute(
      sql`select current_release_id from catalog_release_heads where scope_key='public'`,
    )
    return (
      (result.rows[0] as { current_release_id: string } | undefined)?.current_release_id ?? null
    )
  }

  async listReleaseCurves(releaseId: string, filter: BenchmarkCurveFilter) {
    const release = await this.database.execute(
      // 번들 적재 릴리스는 발행 기록이 없으므로 적재 시각을 사용한다.
      sql`select coalesce(m.published_at, rr.loaded_at) as published_at from reference_releases rr
        left join catalog_release_manifests m on m.release_id=rr.id
        where rr.id=${releaseId} and rr.scope='public'`,
    )
    const published = release.rows[0] as { published_at: unknown } | undefined
    if (published === undefined) return null
    const after = filter.cursor === undefined ? null : String(decodePageCursor(filter.cursor, 1)[0])
    const result = await this.database.execute(sql`select r.id, r.content_hash, r.payload
      from catalog_release_items i join reference_revisions r on r.id=i.revision_id
      where i.release_id=${releaseId} and r.kind='throughput' and r.scope_key='public'
        and (${filter.model ?? null}::text is null or r.payload->>'model'=${filter.model ?? null})
        and (${filter.hardware ?? null}::text is null or r.payload->>'hardwareId'=${filter.hardware ?? null})
        and (${after}::text is null or i.logical_key > ${after})
      order by i.logical_key limit ${filter.limit + 1}`)
    const rows = result.rows as unknown as CurveRow[]
    const items = rows.slice(0, filter.limit).map(curveOf)
    const last = items.at(-1)
    return {
      items,
      publishedAt: isoOf(published.published_at),
      nextCursor:
        rows.length > filter.limit && last !== undefined
          ? encodePageCursor([last.logicalKey])
          : null,
    }
  }

  async findReleaseCurve(releaseId: string, revisionId: string) {
    const result = await this.database.execute(sql`select r.id, r.content_hash, r.payload
      from catalog_release_items i join reference_revisions r on r.id=i.revision_id
      where i.release_id=${releaseId} and r.id=${revisionId} and r.kind='throughput'
        and r.scope_key='public' and ${publicRelease(releaseId)}`)
    const row = result.rows[0] as CurveRow | undefined
    return row === undefined ? null : curveOf(row)
  }

  async findPublishedCurve(revisionId: string) {
    const result = await this.database.execute(sql`select r.id, r.content_hash, r.payload
      from reference_revisions r
      where r.id=${revisionId} and r.kind='throughput' and r.scope_key='public'
        and exists (select 1 from catalog_release_items i join reference_releases rr on rr.id=i.release_id
          where i.revision_id=r.id and rr.scope='public')`)
    const row = result.rows[0] as CurveRow | undefined
    return row === undefined ? null : curveOf(row)
  }
}
