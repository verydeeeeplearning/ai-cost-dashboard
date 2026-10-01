import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { AggregatorObservation } from '@/application/platform/catalog/cross-check-aggregators'
import type { AggregatorFeed } from '@/application/platform/ports/aggregator-feeds'
import type { SourceHttpClient } from '@/infrastructure/ingestion/http/source-http-client'
import { LiteLlmPricesFeed } from '@/infrastructure/ingestion/aggregators/litellm-prices-feed'
import { ModelsDevFeed } from '@/infrastructure/ingestion/aggregators/models-dev-feed'
import { OpenRouterModelsFeed } from '@/infrastructure/ingestion/aggregators/openrouter-models-feed'
import { ShadeformInstanceTypesFeed } from '@/infrastructure/ingestion/aggregators/shadeform-instance-types-feed'
import { contractClient } from '../../../support/source-connector-contract'

/** 2026-09-30에 저장한 실제 공개 응답에서 비교 대상 모델과 GPU만 남긴 fixture다. */
const fixture = (name: string) => readFileSync(`test/support/ingestion/aggregators/${name}`)

async function observationsOf(
  connectorType: string,
  create: (http: SourceHttpClient) => AggregatorFeed,
  name: string,
): Promise<{ observations: readonly AggregatorObservation[]; urls: string[] }> {
  const urls: string[] = []
  const { http } = contractClient(connectorType, (url) => {
    urls.push(url)
    return { body: fixture(name), contentType: 'application/json' }
  })
  return { observations: await create(http).fetchObservations(), urls }
}

const find = (
  observations: readonly AggregatorObservation[],
  provider: string,
  model: string,
  dimension: AggregatorObservation['dimension'],
) =>
  observations
    .filter(
      (item) => item.provider === provider && item.model === model && item.dimension === dimension,
    )
    .map(({ rate }) => rate)

describe('집계기 수집 어댑터(2D 7-4, Task 7.12)', () => {
  it('models.dev는 가격이 없는 모델도 발견하고 같은 원문 ID를 공급업체별 채널로 구분한다', async () => {
    const raw = JSON.stringify({
      first: {
        name: 'First Provider',
        models: {
          shared: {
            id: 'shared',
            name: 'New Model',
            limit: { context: 128000, output: 8192 },
            open_weights: true,
          },
        },
      },
      second: {
        name: 'Second Provider',
        models: {
          shared: {
            id: 'shared',
            name: 'New Model',
            cost: { input: 'bad' },
            limit: { context: 'many' },
          },
        },
      },
    })
    const { http } = contractClient('models-dev-api', () => ({
      body: raw,
      contentType: 'application/json',
    }))
    const page = await new ModelsDevFeed(http).fetchPage(null)
    expect(page.modelRows).toMatchObject([
      {
        providerModelId: 'shared',
        channel: 'models-dev:first',
        location: 'first.models.shared',
        payload: {
          name: 'New Model',
          provider: 'First Provider',
          contextWindow: '128000',
          weights: 'open',
          listingPurpose: 'supplement',
        },
      },
      {
        providerModelId: 'shared',
        channel: 'models-dev:second',
        location: 'second.models.shared',
        payload: { name: 'New Model', contextWindow: 'many' },
      },
    ])
    expect(new TextDecoder().decode(page.evidence.bytes)).toBe(raw)
    expect(page.rows).toEqual([])
    expect(page.nextCursor).toBeNull()
  })

  it('models.dev의 원문 모델을 해석하지 못한 항목이 있으면 다른 모델을 보존하고 일부 목록으로 표시한다', async () => {
    const { http } = contractClient('models-dev-api', () => ({
      body: JSON.stringify({
        provider: {
          models: { good: { name: 'Good Model', limit: { context: true } }, invalid: null },
        },
      }),
      contentType: 'application/json',
    }))
    const page = await new ModelsDevFeed(http).fetchPage(null)
    expect(page.modelRows).toHaveLength(1)
    expect(page.modelRows![0]!.payload.contextWindow).toBe(true)
    expect(page.listComplete).toBe(false)
    expect(page.skipped).toContainEqual({
      location: 'provider.models.invalid',
      code: 'SOURCE_ROW_MALFORMED',
    })
  })
  it('models.dev는 공급업체별 100만 토큰당 기본 단가를 그대로 기록한다', async () => {
    // Act
    const { observations, urls } = await observationsOf(
      'models-dev-api',
      (http) => new ModelsDevFeed(http),
      'models-dev.json',
    )

    // Assert
    expect(urls).toEqual(['https://models.dev/api.json'])
    expect(find(observations, 'cerebras', 'gpt-oss-120b', 'input_token')).toEqual(['0.35'])
    expect(find(observations, 'cerebras', 'gpt-oss-120b', 'output_token')).toEqual(['0.75'])
    expect(
      find(observations, 'amazon-bedrock', 'global.anthropic.claude-opus-5-5', 'output_token'),
    ).toEqual(['20'])
    expect(observations.every(({ aggregator }) => aggregator === 'models-dev')).toBe(true)
  })

  it('LiteLLM은 1토큰당 단가를 100만 토큰당 단가로 환산하고, 부동소수 오차는 소수점 12자리로 반올림하며, 0원 항목과 설명 항목을 제외한다', async () => {
    // Act
    const { observations } = await observationsOf(
      'litellm-prices',
      (http) => new LiteLlmPricesFeed(http),
      'litellm.json',
    )

    // Assert
    expect(find(observations, 'deepinfra', 'openai/gpt-oss-120b', 'input_token')).toEqual(['0.037'])
    expect(
      find(observations, 'bedrock_converse', 'us.anthropic.claude-opus-5-5', 'output_token'),
    ).toEqual(['22'])
    expect(find(observations, 'anthropic', 'claude-opus-5-5', 'input_token')).toEqual(['4'])
    expect(find(observations, 'databricks', 'databricks-gpt-oss-120b', 'input_token')).toEqual([
      '0.15001',
    ])
    expect(observations.some(({ provider }) => provider === 'lemonade')).toBe(false)
    expect(observations.some(({ model }) => model === 'sample_spec')).toBe(false)
  })

  it('OpenRouter는 모델 제작사를 공급업체로 기록하고, 배치 변형을 제외한다', async () => {
    // Act
    const { observations } = await observationsOf(
      'openrouter-models',
      (http) => new OpenRouterModelsFeed(http),
      'openrouter-models.json',
    )

    // Assert
    expect(find(observations, 'anthropic', 'claude-opus-5.5', 'input_token')).toEqual(['4'])
    expect(find(observations, 'anthropic', 'claude-opus-5.5', 'output_token')).toEqual(['20'])
    expect(observations.some(({ model }) => model.includes(':'))).toBe(false)
  })

  it('Shadeform은 인스턴스 가격(센트)을 GPU 1개 시간당 USD로 바꾸고, 등록 하드웨어의 SXM 제품만 기록한다', async () => {
    // Act
    const { observations, urls } = await observationsOf(
      'shadeform-instance-types',
      (http) => new ShadeformInstanceTypesFeed(http),
      'shadeform.json',
    )

    // Assert
    expect(urls).toEqual(['https://api.shadeform.ai/v1/instances/types'])
    expect(find(observations, 'voltagepark', 'h100', 'gpu_hour')).toEqual(['1.99'])
    expect(find(observations, 'nebius', 'h200', 'gpu_hour')).toEqual(['4.63'])
    expect(find(observations, 'paperspace', 'a100', 'gpu_hour')).toEqual(['3.22'])
    // PCIe H100(latitude), H100 NVL, A6000은 등록 하드웨어와 다른 제품이다.
    expect(find(observations, 'latitude', 'h100', 'gpu_hour')).toEqual([])
    expect(
      observations.every(({ model }) => ['h100', 'h200', 'b200', 'a100'].includes(model)),
    ).toBe(true)
  })

  it('구조가 다른 응답은 구조 변경 오류로 거부한다', async () => {
    // Arrange
    const feeds: [string, (http: SourceHttpClient) => AggregatorFeed][] = [
      ['models-dev-api', (http) => new ModelsDevFeed(http)],
      ['litellm-prices', (http) => new LiteLlmPricesFeed(http)],
      ['openrouter-models', (http) => new OpenRouterModelsFeed(http)],
      ['shadeform-instance-types', (http) => new ShadeformInstanceTypesFeed(http)],
    ]

    // Act and Assert
    for (const [type, create] of feeds) {
      const { http } = contractClient(type, () => ({
        body: '["unexpected"]',
        contentType: 'application/json',
      }))
      await expect(create(http).fetchObservations(), type).rejects.toMatchObject({
        code: 'SOURCE_STRUCTURE_CHANGED',
      })
    }
  })
})
