import 'server-only'
import { SourceHttpError, type FetchLike } from '../http/source-http-client'
import sources from './sources.json'

export const SCRAPLING_PATH = '/api/internal/scraping'

/** Python과 TypeScript가 같은 HTML 출처 등록부를 사용한다. */
export function htmlSourceOf(
  key: string,
): { readonly url: string; readonly maxBytes: number } | null {
  return Object.hasOwn(sources, key) ? sources[key as keyof typeof sources] : null
}

/** HTML 원문만 Python Scrapling 함수에서 수집하고, 기존 HTTP 검증과 공급업체 파서로 전달한다. */
export function createScraplingFetch(
  connectorType: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
): FetchLike {
  return async (url, init) => {
    const source = htmlSourceOf(connectorType)
    const safe = source?.url ?? ''
    if (source === null || url !== source.url)
      throw new SourceHttpError(
        'SOURCE_URL_NOT_ALLOWED',
        '등록한 HTML 가격표 주소가 아니다.',
        safe,
        false,
      )

    const secret = env.CRON_SECRET
    let service: URL
    try {
      const address =
        env.SCRAPLING_SERVICE_URL ||
        (env.VERCEL_ENV === 'production' && env.VERCEL_PROJECT_PRODUCTION_URL
          ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}${SCRAPLING_PATH}`
          : '')
      service = new URL(address)
      const local =
        service.protocol === 'http:' &&
        env.VERCEL_ENV === undefined &&
        ['127.0.0.1', 'localhost', '[::1]'].includes(service.hostname)
      if (
        !secret ||
        (!local && service.protocol !== 'https:') ||
        service.username ||
        service.password ||
        service.search ||
        service.hash ||
        service.pathname !== SCRAPLING_PATH
      )
        throw new Error('invalid configuration')
    } catch {
      throw new SourceHttpError(
        'SCRAPLING_NOT_CONFIGURED',
        'Scrapling 수집 함수의 주소와 인증 설정이 필요하다.',
        safe,
        false,
      )
    }

    return globalThis.fetch(service.href, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${secret}` },
      body: JSON.stringify({ source: connectorType }),
      redirect: 'manual',
      signal: init?.signal,
      cache: 'no-store',
    })
  }
}
