import { describe, expect, it } from 'vitest'
import type { CatalogSourceRecord } from '@/application/platform/ports/ingestion'
import { AwsPricingConnector } from '@/infrastructure/ingestion/aws/aws-pricing-connector'
import { AzurePricesConnector } from '@/infrastructure/ingestion/azure/azure-prices-connector'
import { AnthropicPricingConnector } from '@/infrastructure/ingestion/official/anthropic-pricing-connector'
import { OpenAiPricingConnector } from '@/infrastructure/ingestion/official/openai-pricing-connector'
import { OpenRouterConnector } from '@/infrastructure/ingestion/openrouter/openrouter-connector'
import { RegisteredSourceConnectors } from '@/infrastructure/ingestion/registered-source-connectors'

const source = (connectorType: string): CatalogSourceRecord => ({
  id: 'source-1',
  kind: 'price',
  scope: { kind: 'public' },
  connectorType,
  parserVersion: 'x',
  enabled: true,
  autoPublish: false,
})

describe('등록 출처의 커넥터 선택(2C 4-5)', () => {
  it('서버 등록부의 커넥터 종류만 커넥터를 만들고, 파일 입력과 알 수 없는 종류는 null이다', () => {
    // Arrange
    const connectors = new RegisteredSourceConnectors()

    // Act and Assert
    expect(connectors.connectorFor(source('openrouter-models'))).toBeInstanceOf(OpenRouterConnector)
    expect(connectors.connectorFor(source('azure-retail-prices'))).toBeInstanceOf(
      AzurePricesConnector,
    )
    expect(connectors.connectorFor(source('aws-price-list'))).toBeInstanceOf(AwsPricingConnector)
    expect(connectors.connectorFor(source('anthropic-pricing-page'))).toBeInstanceOf(
      AnthropicPricingConnector,
    )
    expect(connectors.connectorFor(source('openai-pricing-page'))).toBeInstanceOf(
      OpenAiPricingConnector,
    )
    expect(connectors.connectorFor(source('manual_upload'))).toBeNull()
    expect(connectors.connectorFor(source('constructor'))).toBeNull()
  })
})
