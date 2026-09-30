import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { SourcePage } from '@/application/platform/ports/source-connector'
import { normalizePriceRow } from '@/application/platform/catalog/normalize-price-record'
import { DeepInfraConnector } from '@/infrastructure/ingestion/inference/deepinfra-connector'
import { NovitaConnector } from '@/infrastructure/ingestion/inference/novita-connector'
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
