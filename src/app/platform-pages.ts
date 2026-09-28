import type { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'

interface Page<T> {
  readonly items: readonly T[]
  readonly nextCursor: string | null
}

/** 조직 API의 불투명 커서를 따라 모든 쪽을 순서대로 불러온다. */
export async function listAllPages<T>(
  api: PlatformApiClient,
  path: string,
  limit: number | null = 100,
): Promise<readonly T[]> {
  const items: T[] = []
  const seen = new Set<string>()
  const separator = path.includes('?') ? '&' : '?'
  let cursor: string | null = null
  do {
    const query = new URLSearchParams()
    if (limit !== null) query.set('limit', String(limit))
    if (cursor !== null) query.set('cursor', cursor)
    const url = query.size === 0 ? path : `${path}${separator}${query}`
    const page: Page<T> = await api.request<Page<T>>(url)
    items.push(...page.items)
    cursor = page.nextCursor
    if (cursor !== null) {
      if (seen.has(cursor)) throw new Error('목록의 커서를 다시 받았다.')
      seen.add(cursor)
    }
  } while (cursor !== null)
  return items
}
