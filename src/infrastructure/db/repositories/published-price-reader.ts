import 'server-only'
import { sql } from 'drizzle-orm'
import type { PublishedPriceReader } from '@/application/platform/ports/published-prices'
import type { PriceDimension, PriceRevision } from '@/domain/platform/catalog/price-revision'
import type { PlatformDatabase } from './platform-database'

/** 과금 항목은 PRICE_DIMENSIONS의 값이므로 SQL 문자열 상수로 안전하게 쓸 수 있다. 다른 글자가 있으면 거부한다. */
const literal = (dimension: PriceDimension) => {
  if (!/^[a-z_]+$/.test(dimension)) throw new Error(`과금 항목 형식이 다르다: ${dimension}`)
  return `'${dimension}'`
}

const isoOf = (value: unknown) =>
  value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString()

/**
 * 공개 발행한 가격의 DB 읽기다(2D 7-3, 7-4). 공개 릴리스의 항목에 포함된 가격 개정 중 지정한 과금 항목만 반환하고,
 * 조직 범위 릴리스와 항목에 연결하지 않은 개정은 반환하지 않는다.
 */
export class DbPublishedPriceReader implements PublishedPriceReader {
  constructor(private readonly database: PlatformDatabase) {}

  async currentPublicReleaseId(): Promise<string | null> {
    const result = await this.database.execute(
      sql`select current_release_id from catalog_release_heads where scope_key='public'`,
    )
    return (
      (result.rows[0] as { current_release_id: string } | undefined)?.current_release_id ?? null
    )
  }

  async releasePrices(releaseId: string, dimensions: readonly PriceDimension[]) {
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
        and r.payload->>'dimension' = any(${sql.raw(`array[${dimensions.map(literal).join(',')}]::text[]`)})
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
