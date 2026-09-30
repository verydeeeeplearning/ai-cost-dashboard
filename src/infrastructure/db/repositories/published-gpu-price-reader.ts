import 'server-only'
import { sql } from 'drizzle-orm'
import type { PublishedGpuPriceReader } from '@/application/platform/ports/published-gpu-prices'
import type { PriceRevision } from '@/domain/platform/catalog/price-revision'
import type { PlatformDatabase } from './platform-database'

const isoOf = (value: unknown) =>
  value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString()

/**
 * 공개 발행한 GPU 시간 가격의 DB 읽기다(2D 7-3). 공개 릴리스의 항목에 포함된 gpu_hour 가격 개정만 반환하고, 조직
 * 범위 릴리스와 항목에 연결하지 않은 개정은 반환하지 않는다.
 */
export class DbPublishedGpuPriceReader implements PublishedGpuPriceReader {
  constructor(private readonly database: PlatformDatabase) {}

  async currentPublicReleaseId(): Promise<string | null> {
    const result = await this.database.execute(
      sql`select current_release_id from catalog_release_heads where scope_key='public'`,
    )
    return (
      (result.rows[0] as { current_release_id: string } | undefined)?.current_release_id ?? null
    )
  }

  async releaseGpuPrices(releaseId: string) {
    const release = await this.database.execute(
      // 번들 적재 릴리스는 발행 기록이 없으므로 적재 시각을 사용한다.
      sql`select coalesce(m.published_at, rr.loaded_at) as published_at from reference_releases rr
        left join catalog_release_manifests m on m.release_id=rr.id
        where rr.id=${releaseId} and rr.scope='public'`,
    )
    const published = release.rows[0] as { published_at: unknown } | undefined
    if (published === undefined) return null
    const result = await this.database.execute(sql`select r.id, r.content_hash, r.payload
      from catalog_release_items i join reference_revisions r on r.id=i.revision_id
      where i.release_id=${releaseId} and r.kind='price' and r.scope_key='public'
        and r.payload->>'dimension'='gpu_hour'
      order by i.logical_key`)
    const prices = result.rows.map((row) => {
      const { id, content_hash, payload } = row as {
        id: string
        content_hash: string
        payload: Omit<PriceRevision, 'id' | 'contentHash'>
      }
      return { ...payload, id, contentHash: content_hash }
    })
    return { publishedAt: isoOf(published.published_at), prices }
  }
}
