import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { SourcePage } from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '@/infrastructure/ingestion/http/source-http-client'
import { normalizePriceRow } from '@/application/platform/catalog/normalize-price-record'
import { AzureFoundryPricesConnector } from '@/infrastructure/ingestion/azure/azure-foundry-prices-connector'
import { BedrockPriceListConnector } from '@/infrastructure/ingestion/aws/bedrock-price-list-connector'
import { DeepInfraConnector } from '@/infrastructure/ingestion/inference/deepinfra-connector'
import { OciGenerativeAiConnector } from '@/infrastructure/ingestion/oci/oci-generative-ai-connector'
import { NovitaConnector } from '@/infrastructure/ingestion/inference/novita-connector'
import { CloudflarePricingConnector } from '@/infrastructure/ingestion/official/cloudflare-pricing-connector'
import { GeminiPricingConnector } from '@/infrastructure/ingestion/official/gemini-pricing-connector'
import { XaiModelsConnector } from '@/infrastructure/ingestion/official/xai-models-connector'
import {
  CEREBRAS_MODELS,
  SAMBANOVA_MODELS,
  TokenPriceListConnector,
} from '@/infrastructure/ingestion/inference/token-price-list-connector'
import { contractClient } from '../../../support/source-connector-contract'

/** 저장한 실제 공개 응답이다(2026-09-30 조회). 큰 응답은 대표 모델만 남겼다. */
const fixture = (name: string) => readFileSync(`test/support/ingestion/${name}`)
const jsonClient = (connectorType: string, body: string | Uint8Array) =>
  contractClient(connectorType, () => ({ body, contentType: 'application/json' })).http

type Rows = SourcePage['rows']
/** 모델 1개의 행을 [과금 항목, 단위 수량, 단가]로 정리한다. */
const pricesOf = (rows: Rows, modelId: string) =>
  rows
    .filter((row) => row.values.modelId === modelId)
    .map((row) => [row.values.dimension, row.values.unitQuantity, row.values.rate])
const rowOf = (rows: Rows, modelId: string, dimension: string) =>
  rows.find((row) => row.values.modelId === modelId && row.values.dimension === dimension)

describe('공식 공급업체 목록의 모델 발견(DW2-1)', () => {
  it.each([
    [
      'deepinfra-models',
      (http: SourceHttpClient) => new DeepInfraConnector(http),
      [{ model_name: 'lab/new-model' }],
    ],
    [
      'novita-models',
      (http: SourceHttpClient) => new NovitaConnector(http),
      { data: [{ id: 'lab/new-model', display_name: 'New Model', model_type: 'chat' }] },
    ],
    [
      'cerebras-models',
      (http: SourceHttpClient) => new TokenPriceListConnector(CEREBRAS_MODELS, http),
      { data: [{ id: 'lab/new-model', name: 'New Model' }] },
    ],
    [
      'sambanova-models',
      (http: SourceHttpClient) => new TokenPriceListConnector(SAMBANOVA_MODELS, http),
      { data: [{ id: 'lab/new-model' }] },
    ],
  ] as const)('%s의 공식 목록에서도 가격 없는 신규 모델을 발견한다', async (type, create, body) => {
    const { http } = contractClient(type, () => ({
      body: JSON.stringify(body),
      contentType: 'application/json',
    }))
    const page = await create(http).fetchPage(null)
    expect(page.modelRows).toHaveLength(1)
    expect(page.modelRows![0]).toMatchObject({
      providerModelId: 'lab/new-model',
      payload: { listingPurpose: 'discovery' },
    })
    expect(page.rows).toEqual([])
  })
})

describe('DeepInfra 모델 목록(2D 7-2, Test 7.4)', () => {
  const page = () =>
    new DeepInfraConnector(
      jsonClient('deepinfra-models', fixture('deepinfra-models.json')),
    ).fetchPage(null)

  it('1토큰당 센트(지수 표기)를 100만 토큰당 USD로 정확하게 환산하고, 양자화를 시장 차원에 기록한다', async () => {
    // Act
    const { rows } = await page()

    // Assert: 공개 가격표의 gpt-oss-120b는 입력 $0.037, 출력 $0.17(100만 토큰)이다.
    expect(pricesOf(rows, 'openai/gpt-oss-120b')).toEqual([
      ['input_token', '1000000', '0.037'],
      ['output_token', '1000000', '0.17'],
    ])
    expect(rowOf(rows, 'openai/gpt-oss-120b', 'input_token')).toMatchObject({
      market: { vendorChannel: 'direct', quantization: 'bfloat16' },
      values: { provider: 'DeepInfra', channel: 'deepinfra', currency: 'USD' },
    })
    expect(rowOf(rows, 'Qwen/Qwen3.5-122B-A10B', 'input_token')?.market).toEqual({
      vendorChannel: 'direct',
      quantization: 'fp4',
    })
    expect(rowOf(rows, 'moonshotai/Kimi-K3', 'input_token')?.market).toEqual({
      vendorChannel: 'direct',
    })
    expect(
      rows.every((row) =>
        normalizePriceRow(row).issues.every((issue) => issue.severity !== 'blocking'),
      ),
    ).toBe(true)
  })

  it('입력 가격에 곱하는 비율(캐시, 우선·유연 등급)은 원문에 없는 값을 만들므로 행을 만들지 않고 제외 사유를 기록한다', async () => {
    // Act
    const { rows, skipped } = await page()

    // Assert
    expect(pricesOf(rows, 'moonshotai/Kimi-K3').map(([dimension]) => dimension)).toEqual([
      'input_token',
      'output_token',
    ])
    expect(skipped).toContainEqual({
      location: '[2].pricing.rate_per_input_token_cached',
      code: 'RATE_MULTIPLIER_NOT_SUPPORTED',
    })
    expect(skipped).toContainEqual({
      location: '[3].pricing.rate_per_service_tier_priority',
      code: 'RATE_MULTIPLIER_NOT_SUPPORTED',
    })
  })

  it('종료일이 지난 모델과 토큰 과금이 아닌 모델은 제외하고, 종료 예정 모델은 종료일을 기록하며, 할인 표시는 경고한다', async () => {
    // Act
    const { rows, skipped } = await page()

    // Assert
    expect(skipped).toContainEqual({ location: '[0]', code: 'PRICE_TYPE_NOT_SUPPORTED' })
    expect(skipped).toContainEqual({ location: '[1]', code: 'MODEL_RETIRED' })
    expect(skipped).toContainEqual({ location: '[4]', code: 'MODEL_RETIRED' })
    expect(skipped).toContainEqual({ location: '[7]', code: 'MODEL_RETIRED' })
    expect(rowOf(rows, 'Qwen/Qwen3.5-122B-A10B', 'input_token')?.values.effectiveUntil).toBe(
      '2026-10-01',
    )
    expect(rowOf(rows, 'zai-org/GLM-5.3', 'input_token')?.sourceIssues).toEqual([
      { code: 'SOURCE_DISCOUNT_ACTIVE', severity: 'warning', field: 'rate' },
    ])
  })
})

describe('Novita 모델 목록(2D 7-2, Test 7.4)', () => {
  const body = () => JSON.parse(fixture('novita-models.json').toString('utf-8'))
  const page = (value: unknown = body()) =>
    new NovitaConnector(jsonClient('novita-models', JSON.stringify(value))).fetchPage(null)

  it('100만 토큰당 USD 문자열을 읽고, 0.0001 USD 단위 정수와 일치하는지 확인한다', async () => {
    // Act
    const { rows } = await page()

    // Assert
    expect(pricesOf(rows, 'zai-org/glm-5.3-flash')).toEqual([
      ['input_token', '1000000', '0.15'],
      ['output_token', '1000000', '0.5'],
      ['cache_read', '1000000', '0.03'],
    ])
    expect(rowOf(rows, 'zai-org/glm-5.3-flash', 'input_token')).toMatchObject({
      market: { vendorChannel: 'direct' },
      values: { provider: 'Novita', channel: 'novita' },
    })
  })

  it('두 표기가 다르면 단위 변경으로 발행을 막고, 할인 가격은 경고한다', async () => {
    // Arrange
    const changed = body()
    changed.data[0].pricing.prompt.price_per_m = 1501
    changed.data[1].pricing.prompt.price_per_m_decimal = '1.2'
    changed.data[1].pricing.prompt.price_per_m = 12000

    // Act
    const { rows } = await page(changed)

    // Assert
    expect(rowOf(rows, 'zai-org/glm-5.3-flash', 'input_token')?.sourceIssues).toEqual([
      { code: 'SOURCE_UNIT_CHANGED', severity: 'blocking', field: 'unitQuantity' },
    ])
    expect(rowOf(rows, changed.data[1].id, 'input_token')?.sourceIssues).toEqual([
      { code: 'SOURCE_DISCOUNT_ACTIVE', severity: 'warning', field: 'rate' },
    ])
  })

  it('문맥 길이 구간 가격은 구간마다 문맥 조건을 기록한다', async () => {
    // Act
    const { rows } = await page()

    // Assert
    const inputs = rows.filter(
      (row) =>
        row.values.modelId === 'minimax/minimax-m3' && row.values.dimension === 'input_token',
    )
    expect(
      inputs.map((row) => [row.values.contextFrom, row.values.contextUntil, row.values.rate]),
    ).toEqual([
      ['', '524288', '0.3'],
      ['524288', '1000000', '0.6'],
    ])
  })
})

describe('Cerebras·SambaNova 모델 목록(2D 7-2, Test 7.4)', () => {
  it('Cerebras는 1토큰당 USD 문자열을 그대로 읽고, 양자화 표기를 시장 차원의 형식으로 기록한다', async () => {
    // Act
    const { rows } = await new TokenPriceListConnector(
      CEREBRAS_MODELS,
      jsonClient('cerebras-models', fixture('cerebras-models.json')),
    ).fetchPage(null)

    // Assert
    expect(pricesOf(rows, 'gpt-oss-120b')).toEqual([
      ['input_token', '1', '0.00000035'],
      ['output_token', '1', '0.00000075'],
    ])
    expect(rowOf(rows, 'gpt-oss-120b', 'input_token')).toMatchObject({
      market: { vendorChannel: 'direct', quantization: 'fp16-8-weights-only' },
      values: { provider: 'Cerebras', channel: 'cerebras' },
    })
  })

  it('SambaNova는 캐시 읽기 가격을 읽고, 0인 선택 항목(캐시 쓰기)은 행을 만들지 않는다', async () => {
    // Act
    const { rows } = await new TokenPriceListConnector(
      SAMBANOVA_MODELS,
      jsonClient('sambanova-models', fixture('sambanova-models.json')),
    ).fetchPage(null)

    // Assert
    expect(pricesOf(rows, 'MiniMax-M3')).toEqual([
      ['input_token', '1', '0.00000060'],
      ['output_token', '1', '0.00000240'],
      ['cache_read', '1', '0.00000006'],
    ])
    expect(rowOf(rows, 'MiniMax-M3', 'input_token')?.market).toEqual({ vendorChannel: 'direct' })
  })
})

const markdownClient = (connectorType: string, body: string | Uint8Array) =>
  contractClient(connectorType, () => ({ body, contentType: 'text/markdown; charset=utf-8' })).http
/** 행 1개의 [문맥 시작, 문맥 끝, 적용 시작일, 적용 종료일, 단가]다. */
const conditionsOf = (rows: Rows) =>
  rows.map((row) => [
    row.values.contextFrom,
    row.values.contextUntil,
    row.values.effectiveFrom,
    row.values.effectiveUntil,
    row.values.rate,
  ])
const select = (
  rows: Rows,
  modelId: string,
  dimension: string,
  filter: (row: Rows[number]) => boolean = () => true,
) =>
  rows.filter(
    (row) => row.values.modelId === modelId && row.values.dimension === dimension && filter(row),
  )
const standard = (row: Rows[number]) =>
  row.values.batch === '' && (row.market?.serviceTier ?? 'standard') === 'standard'
const tierOf = (tier: string) => (row: Rows[number]) => row.market?.serviceTier === tier
const ratesOf = (rows: Rows) => rows.map((row) => row.values.rate)

describe('Google Gemini 가격 문서(2D 7-2, Test 7.4)', () => {
  const text = () => fixture('gemini-pricing.md').toString('utf-8')
  const page = (body: string = text()) =>
    new GeminiPricingConnector(markdownClient('gemini-pricing-page', body)).fetchPage(null)

  it('모델 절의 API 모델 ID와 100만 토큰 단가를 읽고, 문맥 길이 구간과 예정된 가격 변경을 조건으로 나눈다', async () => {
    // Act
    const { rows } = await page()

    // Assert
    expect(conditionsOf(select(rows, 'gemini-2.5-pro', 'input_token', standard))).toEqual([
      ['', '200000', '', '', '1.25'],
      ['200000', '', '', '', '2.50'],
    ])
    expect(conditionsOf(select(rows, 'gemini-3.8-flash', 'output_token', standard))).toEqual([
      ['', '', '', '2027-01-01', '3.75'],
      ['', '', '2027-01-01', '', '7.50'],
    ])
    expect(select(rows, 'gemini-3.8-flash', 'input_token', standard)[0]).toMatchObject({
      market: { vendorChannel: 'direct', serviceTier: 'standard' },
      values: { provider: 'Google', channel: 'native_api', unitQuantity: '1000000' },
    })
  })

  it('배치는 배치 조건으로, 유연·우선 처리는 서비스 등급으로 구분하고, 캐시 보관료와 텍스트 외 입력 가격은 행을 만들지 않는다', async () => {
    // Act
    const { rows } = await page()

    // Assert
    expect(
      ratesOf(select(rows, 'gemini-2.5-pro', 'input_token', (row) => row.values.batch === 'true')),
    ).toEqual(['0.625', '1.25'])
    expect(ratesOf(select(rows, 'gemini-2.5-pro', 'output_token', tierOf('flex')))).toEqual([
      '5.00',
      '7.50',
    ])
    expect(ratesOf(select(rows, 'gemini-2.5-pro', 'output_token', tierOf('priority')))).toEqual([
      '18.00',
      '27.00',
    ])
    expect(conditionsOf(select(rows, 'gemini-2.5-pro', 'cache_read', standard))).toEqual([
      ['', '200000', '', '', '0.125'],
      ['200000', '', '', '', '0.25'],
    ])
    expect(ratesOf(select(rows, 'gemini-3.5-flash-lite', 'input_token', standard))).toEqual([
      '0.30',
    ])
  })

  it('칸 수가 다른 표 행은 행을 만들지 않고 위치를 기록하며, 해석할 수 없는 가격 칸은 추정하지 않는다', async () => {
    // Arrange: gemini-2.5-pro 표준 입력 행(888번째 줄)의 칸 하나를 지운다.
    const lines = text().split('\n')
    lines[887] = '| Input price | $1.25, prompts \\<= 200k tokens $2.50, prompts \\> 200k tokens |'

    // Act
    const broken = await page(lines.join('\n'))
    const { rows, skipped } = await page()

    // Assert: 293번째 줄은 텍스트 입력 가격이 없는 음성 입력 가격 칸이다.
    expect(broken.skipped).toContainEqual({ location: 'L888', code: 'SOURCE_ROW_MALFORMED' })
    expect(select(broken.rows, 'gemini-2.5-pro', 'input_token', standard)).toEqual([])
    expect(broken.rows.length).toBe(rows.length - 2)
    expect(skipped).toContainEqual({ location: 'L293', code: 'SOURCE_CELL_UNSUPPORTED' })
  })

  it('절 첫 줄에 모델 ID가 여러 개이면 같은 가격 표를 모든 ID에 기록한다', async () => {
    // Act
    const { rows } = await page()

    // Assert
    for (const modelId of ['gemini-3.1-pro-preview', 'gemini-3.1-pro-preview-customtools'])
      expect(ratesOf(select(rows, modelId, 'input_token', standard))).toEqual(['2.00', '4.00'])
  })
})

describe('xAI 모델 문서(2D 7-2, Test 7.4)', () => {
  it('모델 칸의 프롬프트 길이 기준을 문맥 조건으로 기록한다', async () => {
    // Act
    const { rows } = await new XaiModelsConnector(
      markdownClient('xai-models-page', fixture('xai-models.md')),
    ).fetchPage(null)

    // Assert
    expect(conditionsOf(select(rows, 'grok-4.7', 'input_token'))).toEqual([
      ['', '200000', '', '', '2.00'],
      ['200000', '', '', '', '4.00'],
    ])
    expect(ratesOf(select(rows, 'grok-4.7', 'cache_read'))).toEqual(['0.50', '1.00'])
    expect(select(rows, 'grok-4.7', 'output_token')[0]).toMatchObject({
      market: { vendorChannel: 'direct' },
      values: { provider: 'xAI', channel: 'native_api', unitQuantity: '1000000', rate: '6.00' },
    })
  })
})

describe('Cloudflare Workers AI 가격 문서(2D 7-2, Test 7.4)', () => {
  it('LLM 표의 한 칸에 적힌 입력·캐시·출력 가격을 나누어 읽고, 다른 표의 모델은 읽지 않는다', async () => {
    // Act
    const { rows } = await new CloudflarePricingConnector(
      markdownClient('cloudflare-workers-ai-pricing', fixture('cloudflare-pricing.md')),
    ).fetchPage(null)

    // Assert
    expect(pricesOf(rows, '@cf/openai/gpt-oss-120b')).toEqual([
      ['input_token', '1000000', '0.350'],
      ['output_token', '1000000', '0.750'],
    ])
    expect(pricesOf(rows, '@cf/deepseek-ai/deepseek-v4-flash-0731')).toEqual([
      ['input_token', '1000000', '0.440'],
      ['cache_read', '1000000', '0.014'],
      ['output_token', '1000000', '1.320'],
    ])
    expect(rowOf(rows, '@cf/openai/gpt-oss-120b', 'input_token')).toMatchObject({
      market: { vendorChannel: 'direct' },
      values: { provider: 'Cloudflare', channel: 'workers_ai' },
    })
    expect(rows.some((row) => row.values.modelId === '@cf/baai/bge-m3')).toBe(false)
  })
})

describe('AWS Bedrock 가격 목록(2D 7-2, Test 7.4)', () => {
  const INDEX = 'bedrock-region-index.json'
  const connector = () =>
    new BedrockPriceListConnector(
      contractClient('aws-bedrock-price-list', (url) => ({
        body: fixture(
          url.endsWith('/region_index.json') ? INDEX : `bedrock-${url.split('/').at(-2)}.json`,
        ),
        contentType: 'application/json',
      })).http,
    )
  const mantle = (tier: string) => (row: Rows[number]) =>
    row.values.channel === 'bedrock_mantle' &&
    row.market?.serviceTier === tier &&
    row.values.batch === ''

  it('리전 색인에서 리전 가격 파일을 찾아 1K 토큰 단가를 그대로 읽고, 리전마다 1페이지로 나눈다', async () => {
    // Act
    const first = await connector().fetchPage(null)
    const second = await connector().fetchPage(first.nextCursor)

    // Assert
    expect(first.nextCursor).toBe('ap-northeast-2')
    expect(second.nextCursor).toBeNull()
    expect(select(first.rows, 'Kimi K3', 'input_token', mantle('standard'))[0]).toMatchObject({
      market: { vendorChannel: 'csp_managed', serviceTier: 'standard' },
      values: {
        provider: 'Amazon Bedrock',
        region: 'us-east-1',
        unitQuantity: '1000',
        rate: '0.0033000000',
        effectiveFrom: '2026-09-01',
      },
    })
    expect(
      select(second.rows, 'Kimi K3', 'input_token', mantle('standard')).map(
        (row) => row.values.region,
      ),
    ).toEqual(['ap-northeast-2'])
  })

  it('처리 등급, 배치, 교차 리전(global), 판매 경로(mantle)를 구분하고, 캐시 유지 시간 조건과 텍스트 외 토큰은 제외한다', async () => {
    // Act
    const { rows, skipped } = await connector().fetchPage(null)

    // Assert
    expect(ratesOf(select(rows, 'Kimi K3', 'input_token', mantle('priority')))).toEqual([
      '0.0057750000',
    ])
    expect(
      ratesOf(
        select(
          rows,
          'Kimi K3',
          'input_token',
          (row) =>
            row.values.channel === 'bedrock_mantle_global' &&
            row.market?.serviceTier === 'standard',
        ),
      ),
    ).toEqual(['0.0030000000'])
    expect(
      ratesOf(select(rows, 'Kimi K3', 'input_token', (row) => row.values.batch === 'true')),
    ).toEqual(['0.0016500000'])
    expect(ratesOf(select(rows, 'Kimi K3', 'cache_read', mantle('standard')))).toEqual([
      '0.0003300000',
    ])
    expect(
      ratesOf(
        select(
          rows,
          'Kimi K2.5',
          'input_token',
          (row) =>
            row.values.channel === 'bedrock' &&
            row.values.batch === '' &&
            row.market?.serviceTier === 'standard',
        ),
      ),
    ).toEqual(['0.0006000000'])
    expect(select(rows, 'Kimi K3', 'cache_write')).toEqual([])
    // Nova는 교차 리전과 배치 표지가 사용 유형(usagetype)에만 있다.
    expect(
      select(rows, 'Nova 2.0 Pro', 'input_token', (row) => row.market?.serviceTier === 'standard')
        .map((row) => [row.values.channel, row.values.batch])
        .sort(),
    ).toEqual([
      ['bedrock', ''],
      ['bedrock', 'true'],
      ['bedrock_global', ''],
      ['bedrock_global', 'true'],
    ])
    expect(skipped.some(({ code }) => code === 'CONDITION_NOT_SUPPORTED')).toBe(true)
    expect(skipped.some(({ code }) => code === 'PRICE_TYPE_NOT_SUPPORTED')).toBe(true)
  })
})

describe('Azure AI Foundry 가격(2D 7-2, Test 7.4)', () => {
  const page = () =>
    new AzureFoundryPricesConnector(
      jsonClient('azure-foundry-prices', fixture('azure-foundry-eastus2.json')),
    ).fetchPage(null)

  it('미터 이름의 과금 항목·배포 유형 약어를 등록한 표지로만 읽고, 1K·1M 토큰 단위를 구분한다', async () => {
    // Act
    const { rows } = await page()

    // Assert
    expect(rowOf(rows, 'Azure Kimi / K2.6 Thinking', 'input_token')).toMatchObject({
      market: { vendorChannel: 'csp_managed', serviceTier: 'standard' },
      values: {
        provider: 'Microsoft Azure',
        channel: 'azure_foundry_global',
        region: 'eastus2',
        unitQuantity: '1000',
        rate: '0.00095',
      },
      sourceIssues: [
        { code: 'SOURCE_MODEL_NAME_ABBREVIATED', severity: 'warning', field: 'modelId' },
      ],
    })
    expect(rowOf(rows, 'Azure Kimi / K2.6 Thinking', 'output_token')?.values.channel).toBe(
      'azure_foundry_data_zone',
    )
    expect(rowOf(rows, 'Azure Kimi / K2.6', 'cache_read')?.values.rate).toBe('0.00016')
    expect(rowOf(rows, 'Azure OpenAI GPT6 / 6-sol', 'cache_write')).toMatchObject({
      market: { serviceTier: 'priority' },
      values: { unitQuantity: '1000000', rate: '5.0' },
    })
    expect(rowOf(rows, 'Azure OpenAI / gpt 4o 1120', 'input_token')?.values.batch).toBe('true')
  })

  it('문맥 길이 표지(ShortCo, LongCo)는 기준을 알 수 없으므로 발행을 막고, 미세 조정·이미지·예약·배포 유형이 없는 미터는 제외한다', async () => {
    // Act
    const { rows, skipped } = await page()

    // Assert
    expect(
      select(rows, 'Azure OpenAI GPT6 / 6-sol', 'input_token').map((row) =>
        row.sourceIssues?.some((issue) => issue.code === 'SOURCE_CONDITION_UNKNOWN'),
      ),
    ).toEqual([true, true])
    const codes = skipped.map(({ code }) => code)
    expect(
      codes.filter((code) => code === 'PRICE_TYPE_NOT_SUPPORTED').length,
    ).toBeGreaterThanOrEqual(4)
    expect(codes).toContain('SOURCE_METER_UNSUPPORTED')
    expect(rows.some((row) => /FT|Image|gpt4omini-rt/.test(row.values.modelId))).toBe(false)
  })
})

describe('OCI Generative AI 가격 목록(2D 7-2, Test 7.4)', () => {
  const page = () =>
    new OciGenerativeAiConnector(
      jsonClient('oci-price-list', fixture('oci-products.json')),
    ).fetchPage(null)

  it('제품 이름에서 모델과 과금 항목을 나누고, 100만 토큰 단가와 200K 문맥 조건을 기록한다', async () => {
    // Act
    const { rows } = await page()

    // Assert
    expect(pricesOf(rows, 'gpt-oss-120b')).toEqual([
      ['input_token', '1000000', '0.15'],
      ['output_token', '1000000', '0.6'],
    ])
    expect(rowOf(rows, 'gpt-oss-120b', 'input_token')).toMatchObject({
      market: { vendorChannel: 'csp_managed' },
      values: { provider: 'Oracle OCI', channel: 'oci_generative_ai', currency: 'USD' },
    })
    expect(conditionsOf(select(rows, 'Gemini 2.5 Pro', 'input_token'))).toEqual([
      ['', '200000', '', '', '1.25'],
      ['200000', '', '', '', '2.5'],
    ])
    expect(conditionsOf(select(rows, 'Grok 4.2', 'cache_read'))).toEqual([
      ['', '200000', '', '', '0.2'],
      ['200000', '', '', '', '0.4'],
    ])
  })

  it('텍스트가 아닌 입력 가격과 토큰 단위가 아닌 제품은 제외하고, 기준이 없는 문맥 표기는 발행을 막는다', async () => {
    // Act
    const { rows, skipped } = await page()

    // Assert
    expect(ratesOf(select(rows, 'Gemini 2.5 Flash GA', 'input_token'))).toEqual(['0.3'])
    // 우선 처리 제품은 모델 이름의 'Priority'를 서비스 등급으로 기록한다.
    expect(
      select(rows, 'Grok 4.7', 'output_token').map((row) => [
        row.market?.serviceTier,
        row.values.rate,
      ]),
    ).toEqual([
      ['standard', '6'],
      ['standard', '12'],
      ['priority', '12'],
      ['priority', '24'],
    ])
    expect(rows.some((row) => row.values.modelId === 'Meta Llama 4 Scout')).toBe(false)
    expect(skipped.some(({ code }) => code === 'PRICE_UNIT_NOT_SUPPORTED')).toBe(true)
    expect(select(rows, 'Grok 4.6', 'input_token')[0]?.sourceIssues).toEqual([
      { code: 'SOURCE_CONDITION_UNKNOWN', severity: 'blocking', field: 'contextFrom' },
    ])
  })
})
