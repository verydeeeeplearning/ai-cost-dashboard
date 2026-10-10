import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CatalogSourceRecord } from '@/application/platform/ports/ingestion'
import { createScraplingFetch } from '@/infrastructure/ingestion/html/scrapling-fetch'
import htmlSources from '@/infrastructure/ingestion/html/sources.json'
import { RegisteredSourceConnectors } from '@/infrastructure/ingestion/registered-source-connectors'
import { sourceEndpointOf } from '@/infrastructure/ingestion/source-registry'

const TOKEN = 'scraping-fixture-token-only-0123456789'
const ENV = {
  CRON_SECRET: TOKEN,
  SCRAPLING_SERVICE_URL: 'http://127.0.0.1:5328/api/internal/scraping',
}
const source = (connectorType: string): CatalogSourceRecord => ({
  id: 'source-1',
  kind: 'price',
  scope: { kind: 'public' },
  connectorType,
  parserVersion: 'fixture',
  enabled: true,
  autoPublish: false,
})

afterEach(() => vi.unstubAllGlobals())

describe('HTML 가격표의 Scrapling 호출(2D 7-7)', () => {
  it('CoreWeave 기본 수집은 내부 함수의 원문을 기존 가격 파서로 전달한다', async () => {
    const raw = readFileSync('test/support/ingestion/gpu/coreweave.html')
    const fetch = vi.fn(async () => new Response(raw, { headers: { 'content-type': 'text/html' } }))
    vi.stubGlobal('fetch', fetch)
    const connector = new RegisteredSourceConnectors({
      env: ENV,
      lookup: async () => ['20.50.2.1'],
    }).connectorFor(source('coreweave-pricing-page'))!

    const result = await connector.fetchPage(null)

    expect(result.rows).toHaveLength(4)
    expect(result.evidence.bytes).toEqual(new Uint8Array(raw))
    expect(result.evidence.sourceUrl).toBe(htmlSources['coreweave-pricing-page'].url)
    const [url, init] = fetch.mock.calls[0]! as unknown as [string, RequestInit]
    expect(url).toBe(ENV.SCRAPLING_SERVICE_URL)
    expect(init.method).toBe('POST')
    expect(new Headers(init.headers).get('authorization')).toBe(`Bearer ${TOKEN}`)
    expect(JSON.parse(init.body as string)).toEqual({ source: 'coreweave-pricing-page' })
    expect(init.redirect).toBe('manual')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('JSON API는 Scrapling 함수와 내부 비밀 값을 사용하지 않는다', async () => {
    const raw = readFileSync('test/support/ingestion/aggregators/openrouter-models.json')
    const fetch = vi.fn(
      async () => new Response(raw, { headers: { 'content-type': 'application/json' } }),
    )
    vi.stubGlobal('fetch', fetch)
    const connector = new RegisteredSourceConnectors({
      env: ENV,
      lookup: async () => ['20.50.2.1'],
    }).connectorFor(source('openrouter-models'))!

    await connector.fetchPage(null)

    const [url, init] = fetch.mock.calls[0]! as unknown as [string, RequestInit]
    expect(url).toBe('https://openrouter.ai/api/v1/models')
    expect(new Headers(init.headers).has('authorization')).toBe(false)
  })

  it('공통 HTML 등록부의 가격표와 노동부 자료 주소·원문 한도가 서버 출처 등록부와 같다', () => {
    expect(Object.keys(htmlSources)).toHaveLength(9)
    expect(htmlSources['moel-labor-release-20260226']).toEqual({
      url: 'https://www.korea.kr/briefing/pressReleaseView.do?newsId=156746270',
      maxBytes: 1048576,
    })
    for (const [key, value] of Object.entries(htmlSources)) {
      const endpoint = sourceEndpointOf(key)!
      const url = new URL(value.url)
      expect(endpoint.origin).toBe(url.origin)
      expect(endpoint.pathPrefixes).toEqual([url.pathname])
      expect(endpoint.maxBytes ?? 5 * 1024 * 1024).toBe(value.maxBytes)
    }
  })

  it('Production은 현재 운영 도메인의 내부 함수를 호출하고 취소 신호를 전달한다', async () => {
    const fetch = vi.fn(async () => new Response('<html></html>'))
    vi.stubGlobal('fetch', fetch)
    const signal = new AbortController().signal
    const read = createScraplingFetch('hot-aisle-pricing-page', {
      CRON_SECRET: TOKEN,
      VERCEL_ENV: 'production',
      VERCEL_PROJECT_PRODUCTION_URL: 'dashboard.example.com',
    })

    await read(htmlSources['hot-aisle-pricing-page'].url, { signal })

    expect(fetch).toHaveBeenCalledWith(
      'https://dashboard.example.com/api/internal/scraping',
      expect.objectContaining({ signal }),
    )
  })

  it.each([
    ['설정 없음', {}],
    ['키 없음', { SCRAPLING_SERVICE_URL: ENV.SCRAPLING_SERVICE_URL }],
    [
      '미리보기 기본 주소',
      {
        CRON_SECRET: TOKEN,
        VERCEL_ENV: 'preview',
        VERCEL_PROJECT_PRODUCTION_URL: 'dashboard.example.com',
      },
    ],
    [
      '외부 평문 주소',
      { CRON_SECRET: TOKEN, SCRAPLING_SERVICE_URL: 'http://external.example.com/scrape' },
    ],
    [
      '사용자 정보 포함',
      { CRON_SECRET: TOKEN, SCRAPLING_SERVICE_URL: 'https://user:pass@example.com/scrape' },
    ],
  ])('%s이면 직접 HTML 수집으로 대체하지 않고 설정 오류를 반환한다', async (_, env) => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const read = createScraplingFetch('coreweave-pricing-page', env)

    await expect(read(htmlSources['coreweave-pricing-page'].url)).rejects.toMatchObject({
      code: 'SCRAPLING_NOT_CONFIGURED',
      retryable: false,
    })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('등록부와 다른 URL은 내부 함수도 호출하지 않는다', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const read = createScraplingFetch('coreweave-pricing-page', ENV)

    await expect(read('https://www.coreweave.com/other')).rejects.toMatchObject({
      code: 'SOURCE_URL_NOT_ALLOWED',
    })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('기존 HTTP 클라이언트는 Scrapling 설정 오류의 사유를 보존한다', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const connector = new RegisteredSourceConnectors({
      env: {},
      lookup: async () => ['20.50.2.1'],
    }).connectorFor(source('coreweave-pricing-page'))!

    await expect(connector.fetchPage(null)).rejects.toMatchObject({
      code: 'SCRAPLING_NOT_CONFIGURED',
      retryable: false,
    })
    expect(fetch).not.toHaveBeenCalled()
  })
})
