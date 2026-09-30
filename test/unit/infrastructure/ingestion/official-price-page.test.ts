import { describe, expect, it, vi } from 'vitest'
import { normalizePriceRow } from '@/application/platform/catalog/normalize-price-record'
import {
  ANTHROPIC_PRICING_URL,
  AnthropicPricingConnector,
} from '@/infrastructure/ingestion/official/anthropic-pricing-connector'
import {
  OPENAI_PRICING_URL,
  OpenAiPricingConnector,
} from '@/infrastructure/ingestion/official/openai-pricing-connector'
import { parseMarkdownTables } from '@/infrastructure/ingestion/markdown/markdown-table'
import {
  SourceHttpClient,
  type FetchLike,
} from '@/infrastructure/ingestion/http/source-http-client'
import { sourceEndpointOf } from '@/infrastructure/ingestion/source-registry'

/**
 * 2026-09-30에 확인한 공개 Markdown 문서의 표 구조(머리글, 단위 표기, 각주, 괄호 설명)를 따른 fixture다. 가격 숫자는
 * 합성 값이며, 실제 가격을 기대값으로 고정하지 않는다.
 */
const ANTHROPIC = `---
title: Pricing
---

This page provides detailed pricing information. All prices are in USD.

## Model pricing

| Model | Base input tokens | 5m cache writes | 1h cache writes | Cache hits and refreshes | Output tokens |
| :---- | :---------------- | :-------------- | :-------------- | :----------------------- | :------------ |
| Claude Alpha 5 | $4 / MTok | $5 / MTok | $8 / MTok | $0.20 / MTok<sup>1</sup> | $20 / MTok |
| Claude Beta 4.1 ([retired, except on Bedrock](https://platform.claude.com/docs/en/about-claude/model-deprecations)) | $15 / MTok | $18.75 / MTok | $30 / MTok | $1.50 / MTok | $75 / MTok |
| Claude Gamma 3 | $1 / KTok | $1.25 / MTok | $2 / MTok | $0.10 / MTok | $5 / MTok |

*<sup>1 Cache hits on Claude Alpha 5 are priced at 0.05x the base input price.</sup>*

## Feature-specific pricing

### Batch processing

| Model | Batch input | Batch output |
| :---- | :---------- | :----------- |
| Claude Alpha 5 | $2 / MTok | $10 / MTok |
`

const OPENAI = `# Pricing

Flagship models

Prices per 1M tokens.

Standard

### Standard pricing data

| Model | Short context input | Short context cached input | Short context cache writes | Short context output | Long context input | Long context cached input | Long context cache writes | Long context output |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| gpt-alpha | $2.00 | $0.20 | $2.50 | $10.00 | $4.00 | $0.40 | $5.00 | $15.00 |
| gpt-beta (<272K context length) | $5.00 | $0.50 | - | $30.00 | $10.00 | $1.00 | - | $45.00 |
| gpt-gamma | $0.25 | $0.025 | - | $2.00 | - | - | - | - |

Batch

### Batch pricing data

| Model | Short context input | Short context cached input | Short context cache writes | Short context output | Long context input | Long context cached input | Long context cache writes | Long context output |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| gpt-gamma | $0.125 | - | - | $1.00 | - | - | - | - |
`

function connectorOf<T>(
  type: 'anthropic-pricing-page' | 'openai-pricing-page',
  body: string,
  create: (http: SourceHttpClient) => T,
  contentType = 'text/markdown; charset=utf-8',
) {
  const fetch = vi.fn<FetchLike>(
    async () => new Response(body, { headers: { 'content-type': contentType } }),
  )
  const http = new SourceHttpClient(sourceEndpointOf(type)!, {
    fetch,
    lookup: async () => ['104.18.2.115'],
    now: () => new Date('2026-09-30T00:10:00.000Z'),
  })
  return { fetch, connector: create(http) }
}
const anthropic = (body = ANTHROPIC, contentType?: string) =>
  connectorOf(
    'anthropic-pricing-page',
    body,
    (http) => new AnthropicPricingConnector(http),
    contentType,
  )
const openai = (body = OPENAI, contentType?: string) =>
  connectorOf('openai-pricing-page', body, (http) => new OpenAiPricingConnector(http), contentType)
const summary = (rows: Awaited<ReturnType<AnthropicPricingConnector['fetchPage']>>['rows']) =>
  rows.map((row) => [
    row.values.modelId,
    row.values.dimension,
    row.values.rate,
    row.values.batch,
    row.values.contextFrom,
    row.values.contextUntil,
  ])

describe('Markdown 표 해석(2C 4-4)', () => {
  it('표의 제목, 머리글, 행을 읽고, 열 수가 다른 행을 따로 기록한다', () => {
    // Act
    const [table] = parseMarkdownTables(
      '## Prices\n\n| A | B |\n| --- | :-: |\n| 1 | 2 |\n| 3 |\n| x \\| y | 4 |\n',
    )

    // Assert
    expect(table).toMatchObject({
      heading: 'Prices',
      headers: ['A', 'B'],
      rows: [
        { line: 5, cells: ['1', '2'] },
        { line: 7, cells: ['x | y', '4'] },
      ],
      brokenRows: [6],
    })
  })

  it('표 제목보다 높은 수준의 가장 가까운 제목을 상위 제목으로 기록한다(2D 7-2)', () => {
    // Act
    const [graded, direct] = parseMarkdownTables(
      '## Model A\n\n### Standard\n\n| A |\n| --- |\n| 1 |\n\n## Model B\n\n| A |\n| --- |\n| 2 |\n',
    )

    // Assert
    expect(graded).toMatchObject({ heading: 'Standard', parentHeading: 'Model A' })
    expect(direct).toMatchObject({ heading: 'Model B', parentHeading: null })
  })
})

describe('Anthropic 공식 가격 문서 어댑터(2C 4-4)', () => {
  it('등록한 Markdown 문서 주소 1개를 요청하고, 원문을 text/plain 근거로 반환한다', async () => {
    // Arrange
    const { fetch, connector } = anthropic()

    // Act
    const page = await connector.fetchPage(null)

    // Assert
    expect(fetch.mock.calls[0]![0]).toBe(ANTHROPIC_PRICING_URL)
    expect(page.evidence).toMatchObject({
      sourceUrl: ANTHROPIC_PRICING_URL,
      contentType: 'text/plain',
    })
    expect(page.nextCursor).toBeNull()
  })

  it('모델 가격 표의 MTok 단가를 100만 토큰 단위 행으로 만들고, 배치 표는 배치 조건 행으로 만든다', async () => {
    // Act
    const { rows } = await anthropic().connector.fetchPage(null)

    // Assert
    expect(summary(rows.filter((row) => row.values.modelId === 'Claude Alpha 5'))).toEqual([
      ['Claude Alpha 5', 'input_token', '4', '', '', ''],
      ['Claude Alpha 5', 'cache_write', '5', '', '', ''],
      ['Claude Alpha 5', 'cache_read', '0.20', '', '', ''],
      ['Claude Alpha 5', 'output_token', '20', '', '', ''],
      ['Claude Alpha 5', 'input_token', '2', 'true', '', ''],
      ['Claude Alpha 5', 'output_token', '10', 'true', '', ''],
    ])
    expect(rows[0]!.values).toMatchObject({
      provider: 'Anthropic',
      channel: 'native_api',
      unitQuantity: '1000000',
      currency: 'USD',
      effectiveFrom: '',
    })
  })

  it('각주가 붙은 단가는 각주 확인 경고를 기록하고, 1시간 캐시 쓰기는 조건을 표현할 수 없어 제외한다', async () => {
    // Act
    const page = await anthropic().connector.fetchPage(null)
    const cacheRead = page.rows.find(
      (row) => row.values.modelId === 'Claude Alpha 5' && row.values.dimension === 'cache_read',
    )!

    // Assert
    expect(normalizePriceRow(cacheRead).issues).toContainEqual({
      code: 'SOURCE_FOOTNOTE',
      severity: 'warning',
      field: 'rate',
    })
    expect(page.skipped).toContainEqual({
      location: 'Model pricing:1h cache writes',
      code: 'CONDITION_NOT_SUPPORTED',
    })
  })

  it('은퇴한 모델은 행을 만들지 않고, 단위가 바뀐 칸은 행을 남기되 발행을 막는다', async () => {
    // Act
    const page = await anthropic().connector.fetchPage(null)
    const gamma = page.rows.find(
      (row) => row.values.modelId === 'Claude Gamma 3' && row.values.dimension === 'input_token',
    )!

    // Assert
    expect(page.rows.some((row) => row.values.modelId.startsWith('Claude Beta'))).toBe(false)
    expect(page.skipped).toContainEqual({
      location: 'L12',
      code: 'MODEL_RETIRED',
    })
    expect(gamma.values.rate).toBe('')
    expect(normalizePriceRow(gamma).issues).toContainEqual({
      code: 'SOURCE_UNIT_CHANGED',
      severity: 'blocking',
      field: 'unitQuantity',
    })
  })

  it.each([
    ['가격 표 삭제', ANTHROPIC.replace('## Model pricing', '## Other')],
    ['열 이름 변경', ANTHROPIC.replace('Base input tokens', 'Input')],
    [
      '열 순서 변경',
      ANTHROPIC.replace(
        '| Base input tokens | 5m cache writes |',
        '| 5m cache writes | Base input tokens |',
      ),
    ],
  ])('%s은 후보 없이 SOURCE_STRUCTURE_CHANGED로 보류한다', async (_, body) => {
    // Act
    const error = await anthropic(body)
      .connector.fetchPage(null)
      .catch((reason: unknown) => reason)

    // Assert
    expect(error).toMatchObject({ code: 'SOURCE_STRUCTURE_CHANGED', retryable: false })
  })

  it('Markdown 대신 HTML(스크립트로 그리는 본문)을 받으면 보류한다', async () => {
    // Act
    const error = await anthropic(
      '<!DOCTYPE html><div id="root"></div><script>render()</script>',
      'text/html',
    )
      .connector.fetchPage(null)
      .catch((reason: unknown) => reason)

    // Assert
    expect(error).toMatchObject({ code: 'SOURCE_STRUCTURE_CHANGED' })
  })

  it('모델 칸의 HTML·스크립트 같은 악성 텍스트는 행을 만들지 않는다', async () => {
    // Arrange
    const body = ANTHROPIC.replace('| Claude Gamma 3 |', '| <script>alert(1)</script> |')

    // Act
    const page = await anthropic(body).connector.fetchPage(null)

    // Assert
    expect(page.rows.some((row) => row.values.modelId.includes('<'))).toBe(false)
    expect(page.skipped).toContainEqual({
      location: 'L13',
      code: 'SOURCE_ROW_MALFORMED',
    })
  })
})

describe('OpenAI 공식 가격 문서 어댑터(2C 4-4)', () => {
  it('등록한 Markdown 문서를 요청하고, 표준 표의 100만 토큰 단가를 행으로 만든다', async () => {
    // Arrange
    const { fetch, connector } = openai()

    // Act
    const page = await connector.fetchPage(null)

    // Assert
    expect(fetch.mock.calls[0]![0]).toBe(OPENAI_PRICING_URL)
    expect(summary(page.rows.filter((row) => row.values.modelId === 'gpt-gamma'))).toEqual([
      ['gpt-gamma', 'input_token', '0.25', '', '', ''],
      ['gpt-gamma', 'cache_read', '0.025', '', '', ''],
      ['gpt-gamma', 'output_token', '2.00', '', '', ''],
      ['gpt-gamma', 'input_token', '0.125', 'true', '', ''],
      ['gpt-gamma', 'output_token', '1.00', 'true', '', ''],
    ])
    expect(page.rows[0]!.values).toMatchObject({
      provider: 'OpenAI',
      channel: 'native_api',
      unitQuantity: '1000000',
    })
  })

  it('모델 칸의 문맥 길이 기준(<272K)으로 짧은·긴 문맥 조건을 기록하고, 기준이 없는 긴 문맥 가격은 발행을 막는다', async () => {
    // Act
    const page = await openai().connector.fetchPage(null)
    const beta = page.rows.filter((row) => row.values.modelId === 'gpt-beta')
    const alphaLong = page.rows.find(
      (row) => row.values.modelId === 'gpt-alpha' && row.values.contextFrom !== '',
    )

    // Assert
    expect(summary(beta).filter((row) => row[1] === 'input_token')).toEqual([
      ['gpt-beta', 'input_token', '5.00', '', '', '272000'],
      ['gpt-beta', 'input_token', '10.00', '', '272000', ''],
    ])
    expect(alphaLong).toBeUndefined()
    const blocked = page.rows.find(
      (row) =>
        row.values.modelId === 'gpt-alpha' &&
        row.sourceIssues?.some((issue) => issue.code === 'SOURCE_CONDITION_UNKNOWN'),
    )
    expect(blocked).toBeDefined()
    expect(normalizePriceRow(blocked!).issues.map((issue) => issue.severity)).toContain('blocking')
  })

  it('단위 문장(Prices per 1M tokens)이 없으면 단가 단위를 확인할 수 없으므로 보류한다', async () => {
    // Act
    const error = await openai(OPENAI.replace('Prices per 1M tokens.', 'Prices shown below.'))
      .connector.fetchPage(null)
      .catch((reason: unknown) => reason)

    // Assert
    expect(error).toMatchObject({ code: 'SOURCE_STRUCTURE_CHANGED' })
  })

  it('표준 표의 열이 바뀌면 보류한다', async () => {
    // Act
    const error = await openai(
      OPENAI.replace('| Model | Short context input |', '| Model | Input |'),
    )
      .connector.fetchPage(null)
      .catch((reason: unknown) => reason)

    // Assert
    expect(error).toMatchObject({ code: 'SOURCE_STRUCTURE_CHANGED' })
  })
})
