import { describe, expect, it, vi } from 'vitest'
import { normalizePriceRow } from '@/application/platform/catalog/normalize-price-record'
import { SourceConnectorError } from '@/application/platform/ports/source-connector'
import {
  SourceHttpClient,
  type FetchLike,
} from '@/infrastructure/ingestion/http/source-http-client'
import {
  OPENROUTER_MODELS_URL,
  OPENROUTER_PARSER_VERSION,
  OpenRouterConnector,
} from '@/infrastructure/ingestion/openrouter/openrouter-connector'
import { sourceEndpointOf } from '@/infrastructure/ingestion/source-registry'

/** OpenRouter 모델 목록 응답의 형식이다. 값은 합성 값이며, 실제 가격으로 고정하지 않는다. */
const MODELS = {
  data: [
    {
      id: 'openai/gpt-oss-120b',
      name: 'gpt-oss-120b',
      pricing: {
        prompt: '0.00000009',
        completion: '0.00000045',
        request: '0',
        image: '0',
        web_search: '0',
        internal_reasoning: '0',
        input_cache_read: '0.00000003',
      },
    },
    {
      id: 'meta-llama/llama-3.3-70b-instruct:free',
      name: 'Llama 3.3 70B (free)',
      pricing: { prompt: '0', completion: '0' },
    },
    { id: 'openrouter/auto', name: 'Auto Router', pricing: { prompt: '-1', completion: '-1' } },
    {
      id: 'vendor/new-billing',
      name: 'New billing item',
      pricing: { prompt: '0.000001', completion: '0.000002', video_second: '0.05' },
    },
    { id: 'vendor/missing-unit', name: 'Missing completion', pricing: { prompt: '0.000001' } },
    { id: 'vendor/no-pricing', name: 'No pricing object' },
  ],
}

function connector(body: unknown, init: ResponseInit = {}) {
  const fetch = vi.fn<FetchLike>(
    async () =>
      new Response(typeof body === 'string' ? body : JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
        ...init,
      }),
  )
  const http = new SourceHttpClient(sourceEndpointOf('openrouter-models')!, {
    fetch,
    lookup: async () => ['104.18.2.115'],
    now: () => new Date('2026-09-30T00:10:00.000Z'),
  })
  return { fetch, connector: new OpenRouterConnector(http) }
}

const rowsOf = async (body: unknown) => (await connector(body).connector.fetchPage(null)).rows
const valuesOf = (rows: Awaited<ReturnType<typeof rowsOf>>, modelId: string) =>
  rows
    .filter((row) => row.values.modelId === modelId)
    .map((row) => [row.values.dimension, row.values.unitQuantity, row.values.rate])

describe('OpenRouter 가격 어댑터(2C 4-2)', () => {
  it('전체 행 수가 다르거나 다음 페이지가 있거나 ID 행을 읽지 못하면 완전 목록으로 표시하지 않는다', async () => {
    const model = { id: 'lab/model', name: 'Model', pricing: { prompt: '1', completion: '2' } }
    for (const body of [
      { data: [model], total_count: 2 },
      {
        data: [model],
        total_count: 1,
        links: { next: 'https://openrouter.ai/api/v1/models?page=2' },
      },
      { data: [model, { id: null }], total_count: 2 },
    ])
      expect((await connector(body).connector.fetchPage(null)).listComplete).toBe(false)
    expect(
      (
        await connector({
          data: [model],
          total_count: 1,
          links: { next: null },
        }).connector.fetchPage(null)
      ).listComplete,
    ).toBe(true)
  })
  it('가격 객체가 없거나 가격이 잘못돼도 원문 ID와 모델 메타데이터를 별도로 발견한다', async () => {
    const result = await connector({
      data: [
        {
          id: 'lab/new-version',
          canonical_slug: 'lab/new-version-20261001',
          name: 'New Version',
          context_length: 128000,
        },
        {
          id: 'lab/preview',
          name: 'Preview',
          pricing: { prompt: 'bad', completion: '0.1' },
          context_length: 'many',
        },
      ],
    }).connector.fetchPage(null)
    expect(result.modelRows).toMatchObject([
      {
        providerModelId: 'lab/new-version',
        channel: 'openrouter',
        region: null,
        location: 'data[0]',
        payload: {
          name: 'New Version',
          canonicalSlug: 'lab/new-version-20261001',
          contextWindow: '128000',
        },
      },
      {
        providerModelId: 'lab/preview',
        location: 'data[1]',
        payload: { name: 'Preview', contextWindow: 'many' },
      },
    ])
    expect(result.rows.some((row) => row.values.rate === 'bad')).toBe(true)
  })
  it('등록한 모델 목록 주소 1개를 요청하고, 원문 바이트와 근거 메타데이터를 반환하며, 다음 페이지가 없다', async () => {
    // Arrange
    const { fetch, connector: openRouter } = connector(MODELS)

    // Act
    const page = await openRouter.fetchPage(null)

    // Assert
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch.mock.calls[0]![0]).toBe(OPENROUTER_MODELS_URL)
    expect(openRouter.parserVersion).toBe(OPENROUTER_PARSER_VERSION)
    expect(page.nextCursor).toBeNull()
    expect(page.evidence).toMatchObject({
      sourceUrl: OPENROUTER_MODELS_URL,
      contentType: 'application/json',
      observedAt: new Date('2026-09-30T00:10:00.000Z'),
    })
    expect(new TextDecoder().decode(page.evidence.bytes)).toBe(JSON.stringify(MODELS))
  })

  it('토큰당 USD 문자열을 원래 표기와 단위(1토큰)로 보존하고, 0이 아닌 캐시·요청 가격만 행으로 만든다', async () => {
    // Act
    const rows = await rowsOf(MODELS)

    // Assert
    expect(valuesOf(rows, 'openai/gpt-oss-120b')).toEqual([
      ['input_token', '1', '0.00000009'],
      ['output_token', '1', '0.00000045'],
      ['cache_read', '1', '0.00000003'],
    ])
  })

  it('OpenRouter 가격은 집계기 경유 가격이며, 모델 공급업체의 직접 API 가격으로 표기하지 않는다', async () => {
    // Act
    const [row] = await rowsOf(MODELS)

    // Assert
    expect(row!.values).toMatchObject({
      provider: 'OpenRouter',
      channel: 'openrouter',
      currency: 'USD',
      region: '',
      effectiveFrom: '',
      sourceRef: `${OPENROUTER_MODELS_URL}#openai/gpt-oss-120b`,
    })
    expect(row!.market).toEqual({ vendorChannel: 'aggregator' })
    expect(row!.location).toBe('data[0].pricing.prompt')
  })

  it('무료 모델은 별도 모델 ID의 0원 행이고, 정규화에서 0원 확인 경고를 받는다', async () => {
    // Act
    const rows = await rowsOf(MODELS)
    const free = rows.filter((row) => row.values.modelId.endsWith(':free'))

    // Assert
    expect(free.map((row) => row.values.rate)).toEqual(['0', '0'])
    expect(normalizePriceRow(free[0]!).issues).toContainEqual({
      code: 'ZERO_PRICE_UNVERIFIED',
      severity: 'warning',
      field: 'rate',
    })
  })

  it('요청마다 가격이 달라지는 모델(-1)은 행을 만들지 않고 제외 사유를 기록한다', async () => {
    // Act
    const page = await connector(MODELS).connector.fetchPage(null)

    // Assert
    expect(page.rows.some((row) => row.values.modelId === 'openrouter/auto')).toBe(false)
    expect(page.skipped).toContainEqual({ location: 'data[2]', code: 'VARIABLE_PRICE' })
  })

  it('알 수 없는 과금 항목은 원래 이름의 행으로 남기고, 정규화가 발행을 막는다', async () => {
    // Act
    const rows = await rowsOf(MODELS)
    const unknown = rows.find((row) => row.values.dimension === 'video_second')!

    // Assert
    expect(unknown.values.rate).toBe('0.05')
    expect(normalizePriceRow(unknown).issues).toContainEqual({
      code: 'PRICE_UNIT_UNKNOWN',
      severity: 'blocking',
      field: 'dimension',
    })
  })

  it('입력·출력 가격이 없으면 빈 값의 행을 만들어 누락을 드러내고, 가격 객체가 없는 모델은 제외한다', async () => {
    // Act
    const page = await connector(MODELS).connector.fetchPage(null)
    const missing = page.rows.find(
      (row) =>
        row.values.modelId === 'vendor/missing-unit' && row.values.dimension === 'output_token',
    )!

    // Assert
    expect(missing.values.rate).toBe('')
    expect(normalizePriceRow(missing).issues).toContainEqual({
      code: 'MISSING_VALUE',
      severity: 'blocking',
      field: 'rate',
    })
    expect(page.skipped).toContainEqual({ location: 'data[5]', code: 'SOURCE_ROW_MALFORMED' })
  })

  it('같은 모델이 두 번 있으면 같은 값은 1번만 쓰고, 다른 값은 두 행 모두 발행을 막는다', async () => {
    // Arrange
    const first = MODELS.data[0]!
    const body = {
      data: [
        first,
        first,
        { ...first, id: 'x/dup', pricing: { prompt: '0.1', completion: '0.2' } },
        { ...first, id: 'x/dup', pricing: { prompt: '0.3', completion: '0.2' } },
      ],
    }

    // Act
    const page = await connector(body).connector.fetchPage(null)

    // Assert
    expect(valuesOf(page.rows, 'openai/gpt-oss-120b')).toHaveLength(3)
    expect(page.skipped).toContainEqual({ location: 'data[1]', code: 'DUPLICATE_ROW' })
    const prompts = page.rows.filter(
      (row) => row.values.modelId === 'x/dup' && row.values.dimension === 'input_token',
    )
    expect(prompts).toHaveLength(2)
    for (const row of prompts)
      expect(row.sourceIssues).toContainEqual({
        code: 'SOURCE_DUPLICATE_ROW',
        severity: 'blocking',
        field: 'rate',
      })
  })

  it.each([
    ['빈 모델 목록', { data: [] }, 'SOURCE_EMPTY_RESPONSE'],
    ['data 필드 없음', { models: [] }, 'SOURCE_STRUCTURE_CHANGED'],
    ['배열이 아닌 data', { data: {} }, 'SOURCE_STRUCTURE_CHANGED'],
  ])('%s은 후보 없이 %s로 보류한다', async (_, body, code) => {
    // Act
    const error = await connector(body)
      .connector.fetchPage(null)
      .catch((reason: unknown) => reason)

    // Assert
    expect(error).toBeInstanceOf(SourceConnectorError)
    expect(error).toMatchObject({ code, retryable: false })
  })

  it('429는 재시도 가능한 수집 오류로 전달한다', async () => {
    // Act
    const error = await connector('', { status: 429, headers: { 'retry-after': '60' } })
      .connector.fetchPage(null)
      .catch((reason: unknown) => reason)

    // Assert
    expect(error).toBeInstanceOf(SourceConnectorError)
    expect(error).toMatchObject({ code: 'SOURCE_RATE_LIMITED', retryable: true })
  })

  it('다음 페이지가 없는 출처에 커서를 주면 요청하지 않고 거부한다', async () => {
    // Arrange
    const { fetch, connector: openRouter } = connector(MODELS)

    // Act
    const error = await openRouter.fetchPage('page-2').catch((reason: unknown) => reason)

    // Assert
    expect(error).toMatchObject({ code: 'SOURCE_CURSOR_INVALID', retryable: false })
    expect(fetch).not.toHaveBeenCalled()
  })
})
