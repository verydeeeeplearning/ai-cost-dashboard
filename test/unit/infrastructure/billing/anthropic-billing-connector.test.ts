import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { BillingApiRequest } from '@/application/platform/ports/billing-connections'
import { SourceConnectorError } from '@/application/platform/ports/source-connector'
import { AnthropicBillingConnector } from '@/infrastructure/billing/anthropic-billing-connector'

const KEY = 'sk-ant-admin01-anthropic-secret'
const WORKSPACE_KEY = 'sk-ant-api03-workspace-secret'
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
  new AnthropicBillingConnector({
    credential: () => key,
    fetch,
    lookup: async () => ['160.79.104.10'],
    now: () => new Date('2026-10-01T00:00:00.000Z'),
  })

const request = (overrides: Partial<BillingApiRequest> = {}): BillingApiRequest => ({
  alias: 'acme-anthropic',
  provider: 'anthropic',
  externalAccountId: 'org-anthropic-acme',
  recordKind: 'cost',
  start: '2026-09-01',
  end: '2026-09-03',
  dimensions: ['workspace_id', 'description'],
  page: null,
  ...overrides,
})

describe('Anthropic 비용·사용량 커넥터(2C 7-7, Test 7.19)', () => {
  it('cost_report는 관리자 키와 API 버전 머리글, UTC 기간, 허용 차원으로 요청하고, 센트 단위 금액을 달러로 바꾸며 비용 유형을 구분한다', async () => {
    // Arrange
    const { fetch, calls } = fakeFetch([fixture('anthropic-cost-report-page-1.json')])

    // Act
    const page = await connector(fetch).fetchPage(request())

    // Assert
    const url = new URL(calls[0]!.url)
    expect(url.origin + url.pathname).toBe('https://api.anthropic.com/v1/organizations/cost_report')
    expect(url.searchParams.get('starting_at')).toBe('2026-09-01T00:00:00Z')
    expect(url.searchParams.get('ending_at')).toBe('2026-09-03T00:00:00Z')
    expect(url.searchParams.get('bucket_width')).toBe('1d')
    expect(url.searchParams.get('limit')).toBe('31')
    expect(url.searchParams.getAll('group_by[]')).toEqual(['workspace_id', 'description'])
    expect(calls[0]!.headers.get('x-api-key')).toBe(KEY)
    expect(calls[0]!.headers.get('anthropic-version')).toBe('2023-06-01')
    expect(calls[0]!.headers.get('authorization')).toBeNull()
    expect(page.evidenceUrl).toBe('https://api.anthropic.com/v1/organizations/cost_report')
    expect(page.nextPage).toBe('page_MjAyNi0wOS0wMlQwMDowMDowMFo=')
    expect(page.rows.map(({ values }) => values)).toEqual([
      expect.objectContaining({
        externalAccountId: 'org-anthropic-acme',
        periodStart: '2026-09-01',
        periodEnd: '2026-09-02',
        recordKind: 'cost',
        costKind: 'reported_cost',
        component: 'charge',
        amount: '1.2378912',
        currency: 'USD',
        workspaceId: 'wrkspc_01Alpha',
        modelId: 'claude-opus-5',
        dimension: 'tokens/uncached_input_tokens',
        note: 'Claude Opus 5 Usage - Input Tokens',
      }),
      expect.objectContaining({
        amount: '10',
        workspaceId: 'default',
        modelId: '',
        dimension: 'web_search',
      }),
    ])
    const ids = page.rows.map(({ values }) => values.sourceRecordId)
    expect(new Set(ids).size).toBe(2)
  })

  it('다음 페이지 토큰을 page로 전달하고, 빈 bucket은 공급업체가 밝힌 0원 행이다', async () => {
    // Arrange
    const { fetch, calls } = fakeFetch([fixture('anthropic-cost-report-page-2.json')])

    // Act
    const page = await connector(fetch).fetchPage(
      request({ page: 'page_MjAyNi0wOS0wMlQwMDowMDowMFo=' }),
    )

    // Assert
    expect(new URL(calls[0]!.url).searchParams.get('page')).toBe(
      'page_MjAyNi0wOS0wMlQwMDowMDowMFo=',
    )
    expect(page.nextPage).toBeNull()
    expect(
      page.rows.map(({ values }) => [
        values.periodStart,
        values.component,
        values.amount,
        values.dimension,
      ]),
    ).toEqual([['2026-09-02', 'charge', '0', 'empty_bucket']])
  })

  it('messages 사용량은 캐시 제외 입력·캐시 읽기·캐시 쓰기(5분·1시간)·출력 토큰과 웹 검색 수를 따로 기록하고, 기본 workspace와 서비스 등급을 구분한다', async () => {
    // Arrange
    const { fetch, calls } = fakeFetch([fixture('anthropic-usage-messages.json')])

    // Act
    const page = await connector(fetch).fetchPage(
      request({ recordKind: 'usage', dimensions: ['workspace_id', 'model', 'service_tier'] }),
    )

    // Assert
    const url = new URL(calls[0]!.url)
    expect(url.pathname).toBe('/v1/organizations/usage_report/messages')
    expect(url.searchParams.getAll('group_by[]')).toEqual(['workspace_id', 'model', 'service_tier'])
    expect(
      page.rows.map(({ values }) => [
        values.unit,
        values.quantity,
        values.modelId,
        values.workspaceId,
        values.dimension,
      ]),
    ).toEqual([
      ['input_uncached_tokens', '1500', 'claude-opus-5', 'default', 'batch'],
      ['input_cached_tokens', '200', 'claude-opus-5', 'default', 'batch'],
      ['cache_write_5m_tokens', '300', 'claude-opus-5', 'default', 'batch'],
      ['cache_write_1h_tokens', '0', 'claude-opus-5', 'default', 'batch'],
      ['output_tokens', '500', 'claude-opus-5', 'default', 'batch'],
      ['web_search_requests', '10', 'claude-opus-5', 'default', 'batch'],
    ])
  })

  it('키가 없거나 관리자 키가 아니거나 공급업체가 인증을 거부하거나 응답 구조가 다르면 키를 드러내지 않는 수집 오류다', async () => {
    // Arrange
    const workspaceFetch = fakeFetch([])

    // Act
    const missing = connector(fakeFetch([]).fetch, null).fetchPage(request())
    const workspace = connector(workspaceFetch.fetch, WORKSPACE_KEY).fetchPage(request())
    const denied = connector(fakeFetch([{ status: 403 }]).fetch).fetchPage(request())
    const changed = connector(
      fakeFetch([
        '{"data":[{"starting_at":"2026-09-01T00:00:00Z","ending_at":"2026-09-02T00:00:00Z","results":[{"amount":12,"currency":"USD"}]}],"has_more":false,"next_page":null}',
      ]).fetch,
    ).fetchPage(request())
    const errors = await Promise.all(
      [missing, workspace, denied, changed].map((promise) =>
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
      ['SOURCE_ACCESS_DENIED', false],
      ['SOURCE_STRUCTURE_CHANGED', false],
    ])
    expect(workspaceFetch.calls).toEqual([])
    for (const error of errors) {
      expect(error).toBeInstanceOf(SourceConnectorError)
      expect(error?.message).not.toContain(KEY)
      expect(error?.message).not.toContain(WORKSPACE_KEY)
    }
  })
})
