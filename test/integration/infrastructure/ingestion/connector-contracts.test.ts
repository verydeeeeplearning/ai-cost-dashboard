import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { AzurePricesConnector } from '@/infrastructure/ingestion/azure/azure-prices-connector'
import { DeepInfraConnector } from '@/infrastructure/ingestion/inference/deepinfra-connector'
import { NovitaConnector } from '@/infrastructure/ingestion/inference/novita-connector'
import {
  CEREBRAS_MODELS,
  SAMBANOVA_MODELS,
  TokenPriceListConnector,
} from '@/infrastructure/ingestion/inference/token-price-list-connector'
import { InferenceXSourceConnector } from '@/infrastructure/ingestion/inferencex/inferencex-source-connector'
import { AnthropicPricingConnector } from '@/infrastructure/ingestion/official/anthropic-pricing-connector'
import { CloudflarePricingConnector } from '@/infrastructure/ingestion/official/cloudflare-pricing-connector'
import { GeminiPricingConnector } from '@/infrastructure/ingestion/official/gemini-pricing-connector'
import { OpenAiPricingConnector } from '@/infrastructure/ingestion/official/openai-pricing-connector'
import { XaiModelsConnector } from '@/infrastructure/ingestion/official/xai-models-connector'
import { OpenRouterConnector } from '@/infrastructure/ingestion/openrouter/openrouter-connector'
import {
  contractViolations,
  type ConnectorContractCase,
} from '../../../support/source-connector-contract'

/** 저장한 실제 공개 응답이다(2026-09-30 조회). 큰 응답은 앞부분만 남겼다. */
const fixture = (name: string) => readFileSync(`test/support/ingestion/${name}`)
const json = (body: Uint8Array) => () => ({ body, contentType: 'application/json' })
const markdown = (body: Uint8Array) => () => ({ body, contentType: 'text/markdown' })
const BROKEN_JSON = { body: '{"unexpected":true}', contentType: 'application/json' }
const BROKEN_MARKDOWN = { body: '# 다른 문서\n\n가격 표가 없다.\n', contentType: 'text/markdown' }

const CASES: readonly (ConnectorContractCase & { readonly name: string })[] = [
  {
    name: 'OpenRouter 모델 목록',
    connectorType: 'openrouter-models',
    create: (http) => new OpenRouterConnector(http),
    responses: json(fixture('openrouter-models.json')),
    broken: BROKEN_JSON,
  },
  {
    name: 'Azure Retail Prices',
    connectorType: 'azure-retail-prices',
    create: (http) => new AzurePricesConnector(http),
    responses: json(fixture('azure-h100.json')),
    broken: BROKEN_JSON,
  },
  {
    name: 'Anthropic 가격 문서',
    connectorType: 'anthropic-pricing-page',
    create: (http) => new AnthropicPricingConnector(http),
    responses: markdown(fixture('anthropic-pricing.md')),
    broken: BROKEN_MARKDOWN,
  },
  {
    name: 'OpenAI 가격 문서',
    connectorType: 'openai-pricing-page',
    create: (http) => new OpenAiPricingConnector(http),
    responses: markdown(fixture('openai-pricing.md')),
    broken: BROKEN_MARKDOWN,
  },
  {
    name: 'InferenceX benchmarks',
    connectorType: 'inferencex-benchmarks',
    create: (http) => new InferenceXSourceConnector(http),
    responses: json(readFileSync('test/support/inferencex/benchmarks-minimax-m3.json')),
    broken: BROKEN_JSON,
    // 측정값은 수집할 때 소수 6자리로 기록한다(2C 5-2).
    roundedDigits: 6,
  },
  {
    name: 'DeepInfra 모델 목록',
    connectorType: 'deepinfra-models',
    create: (http) => new DeepInfraConnector(http),
    responses: json(fixture('deepinfra-models.json')),
    broken: BROKEN_JSON,
    // 1토큰당 센트를 100만 토큰당 USD로 바꾼다(× 10^6 ÷ 100).
    unitScales: [10_000],
  },
  {
    name: 'Novita 모델 목록',
    connectorType: 'novita-models',
    create: (http) => new NovitaConnector(http),
    responses: json(fixture('novita-models.json')),
    broken: BROKEN_JSON,
  },
  {
    name: 'Cerebras 모델 목록',
    connectorType: 'cerebras-models',
    create: (http) => new TokenPriceListConnector(CEREBRAS_MODELS, http),
    responses: json(fixture('cerebras-models.json')),
    broken: BROKEN_JSON,
  },
  {
    name: 'SambaNova 모델 목록',
    connectorType: 'sambanova-models',
    create: (http) => new TokenPriceListConnector(SAMBANOVA_MODELS, http),
    responses: json(fixture('sambanova-models.json')),
    broken: BROKEN_JSON,
  },
  {
    name: 'Google Gemini 가격 문서',
    connectorType: 'gemini-pricing-page',
    create: (http) => new GeminiPricingConnector(http),
    responses: markdown(fixture('gemini-pricing.md')),
    broken: BROKEN_MARKDOWN,
  },
  {
    name: 'xAI 모델 문서',
    connectorType: 'xai-models-page',
    create: (http) => new XaiModelsConnector(http),
    responses: markdown(fixture('xai-models.md')),
    broken: BROKEN_MARKDOWN,
  },
  {
    name: 'Cloudflare Workers AI 가격 문서',
    connectorType: 'cloudflare-workers-ai-pricing',
    create: (http) => new CloudflarePricingConnector(http),
    responses: markdown(fixture('cloudflare-pricing.md')),
    broken: BROKEN_MARKDOWN,
  },
]

describe('등록 커넥터의 공통 계약(2D 7-1, 7-2)', () => {
  it.each(CASES)('$name 커넥터는 공통 계약을 지킨다', async (contract) => {
    // Act
    const violations = await contractViolations(contract)

    // Assert
    expect(violations).toEqual([])
  })
})
