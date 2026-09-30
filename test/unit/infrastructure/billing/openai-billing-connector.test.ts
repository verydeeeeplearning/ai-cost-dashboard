import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { BillingApiRequest } from '@/application/platform/ports/billing-connections'
import { SourceConnectorError } from '@/application/platform/ports/source-connector'
import { OpenAiBillingConnector } from '@/infrastructure/billing/openai-billing-connector'

const KEY = 'sk-admin-openai-secret'
const fixture = (name: string) =>
  readFileSync(resolve(__dirname, '../../../support/billing', name), 'utf8')

function fakeFetch(bodies: readonly (string | { status: number })[]) {
  const calls: { url: string; headers: Headers }[] = []
  let index = 0
  const fetch = async (url: string, init?: RequestInit) => {
    calls.push({ url, headers: new Headers(init?.headers) })
    const body = bodies[index++]
    if (body === undefined) throw new Error('예상하지 않은 요청이다.')
    return typeof body === 'string'
      ? new Response(body, { status: 200, headers: { 'content-type': 'application/json' } })
      : new Response('{"error":"denied"}', { status: body.status })
  }
  return { fetch, calls }
}

const connector = (fetch: ReturnType<typeof fakeFetch>['fetch'], key: string | null = KEY) =>
  new OpenAiBillingConnector({
    credential: () => key,
    fetch,
    lookup: async () => ['104.18.33.45'],
    now: () => new Date('2026-10-01T00:00:00.000Z'),
  })

const request = (overrides: Partial<BillingApiRequest> = {}): BillingApiRequest => ({
  alias: 'acme-openai',
  provider: 'openai',
  externalAccountId: 'org-acme',
  recordKind: 'cost',
  start: '2026-09-01',
  end: '2026-09-04',
  dimensions: ['project_id', 'line_item'],
  page: null,
  ...overrides,
})

describe('OpenAI 비용·사용량 커넥터(2C 7-6, Test 7.16)', () => {
  it('비용은 UTC 기간·일별 bucket·허용 차원으로 요청하고, 소수점 12자리로 정규화한 비용 행과 다음 페이지를 반환한다', async () => {
    // Arrange
    const { fetch, calls } = fakeFetch([fixture('openai-costs-page-1.json')])

    // Act
    const page = await connector(fetch).fetchPage(request())

    // Assert
    const url = new URL(calls[0]!.url)
    expect(url.origin + url.pathname).toBe('https://api.openai.com/v1/organization/costs')
    expect(url.searchParams.get('start_time')).toBe('1788220800')
    expect(url.searchParams.get('end_time')).toBe('1788480000')
    expect(url.searchParams.get('bucket_width')).toBe('1d')
    expect(url.searchParams.getAll('group_by')).toEqual(['project_id', 'line_item'])
    expect(calls[0]!.headers.get('authorization')).toBe(`Bearer ${KEY}`)
    expect(page.evidenceUrl).toBe('https://api.openai.com/v1/organization/costs')
    expect(page.nextPage).toBe('page_AAAAAGgZ')
    expect(page.rows.map(({ values }) => values)).toEqual([
      expect.objectContaining({
        externalAccountId: 'org-acme',
        periodStart: '2026-09-01',
        periodEnd: '2026-09-02',
        recordKind: 'cost',
        sourceRecordId: '2026-09-01|proj_alpha|gpt-5-mini, input',
        costKind: 'reported_cost',
        component: 'charge',
        // 원문(0.13080438340307526)은 근거에 보관하고, 행 금액은 실적 규칙의 12자리로 반올림한다.
        amount: '0.130804383403',
        currency: 'USD',
        externalProjectId: 'proj_alpha',
        dimension: 'gpt-5-mini, input',
      }),
      expect.objectContaining({
        sourceRecordId: '2026-09-01|-|gpt-5-mini, output',
        amount: '0.00000015',
        externalProjectId: '',
      }),
    ])
  })

  it('다음 페이지 토큰을 page로 전달하고, 음수 금액은 크레딧, 빈 bucket은 공급업체가 밝힌 0원 행이다', async () => {
    // Arrange
    const { fetch, calls } = fakeFetch([fixture('openai-costs-page-2.json')])

    // Act
    const page = await connector(fetch).fetchPage(request({ page: 'page_AAAAAGgZ' }))

    // Assert
    expect(new URL(calls[0]!.url).searchParams.get('page')).toBe('page_AAAAAGgZ')
    expect(page.nextPage).toBeNull()
    expect(
      page.rows.map(({ values }) => [values.periodStart, values.component, values.amount]),
    ).toEqual([
      ['2026-09-02', 'credit', '-2.5'],
      ['2026-09-03', 'charge', '0'],
    ])
  })

  it('사용량은 모델·프로젝트별 캐시 제외 입력·캐시 입력·출력 토큰과 요청 수를 따로 기록해 입력 토큰을 두 번 세지 않는다', async () => {
    // Arrange
    const { fetch, calls } = fakeFetch([fixture('openai-usage-completions.json')])

    // Act
    const page = await connector(fetch).fetchPage(
      request({ recordKind: 'usage', dimensions: ['project_id', 'model'] }),
    )

    // Assert
    const url = new URL(calls[0]!.url)
    expect(url.pathname).toBe('/v1/organization/usage/completions')
    expect(url.searchParams.getAll('group_by')).toEqual(['project_id', 'model'])
    expect(
      page.rows.map(({ values }) => [
        values.unit,
        values.quantity,
        values.modelId,
        values.recordKind,
      ]),
    ).toEqual([
      ['input_uncached_tokens', '140001', 'gpt-5-mini-2026-08-07', 'usage'],
      ['input_cached_tokens', '1200', 'gpt-5-mini-2026-08-07', 'usage'],
      ['output_tokens', '9756', 'gpt-5-mini-2026-08-07', 'usage'],
      ['requests', '470', 'gpt-5-mini-2026-08-07', 'usage'],
    ])
  })

  it('키가 없거나 공급업체가 인증을 거부하거나 응답 구조가 다르면 키를 드러내지 않는 수집 오류다', async () => {
    // Act
    const missing = connector(fakeFetch([]).fetch, null).fetchPage(request())
    const denied = connector(fakeFetch([{ status: 401 }]).fetch).fetchPage(request())
    const changed = connector(fakeFetch(['{"object":"page","data":{}}']).fetch).fetchPage(request())
    const errors = await Promise.all(
      [missing, denied, changed].map((promise) =>
        promise.then(
          () => null,
          (error: unknown) => error as SourceConnectorError,
        ),
      ),
    )

    // Assert
    expect(errors.map((error) => [error?.code, error?.retryable])).toEqual([
      ['SOURCE_NOT_CONFIGURED', false],
      ['SOURCE_ACCESS_DENIED', false],
      ['SOURCE_STRUCTURE_CHANGED', false],
    ])
    for (const error of errors) {
      expect(error).toBeInstanceOf(SourceConnectorError)
      expect(error?.message).not.toContain(KEY)
    }
  })
})
