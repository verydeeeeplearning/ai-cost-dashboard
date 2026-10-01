import { describe, expect, it } from 'vitest'
import type { CatalogSourceRecord } from '@/application/platform/ports/ingestion'
import { AwsPricingConnector } from '@/infrastructure/ingestion/aws/aws-pricing-connector'
import { AzurePricesConnector } from '@/infrastructure/ingestion/azure/azure-prices-connector'
import { AnthropicPricingConnector } from '@/infrastructure/ingestion/official/anthropic-pricing-connector'
import { OpenAiPricingConnector } from '@/infrastructure/ingestion/official/openai-pricing-connector'
import { OpenRouterConnector } from '@/infrastructure/ingestion/openrouter/openrouter-connector'
import {
  REGISTERED_CONNECTORS,
  RegisteredSourceConnectors,
} from '@/infrastructure/ingestion/registered-source-connectors'
import { sourceEndpointOf } from '@/infrastructure/ingestion/source-registry'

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

describe('수집 출처 등록부(2D 7-1, Task 7.2)', () => {
  it('등록한 커넥터마다 종류·출처 그룹·요청 방식을 1곳에 두고, HTTP 커넥터는 요청 범위와 생성 함수가 모두 있다', () => {
    // Arrange
    const connectors = new RegisteredSourceConnectors()

    // Act
    const types = REGISTERED_CONNECTORS.map(({ connectorType }) => connectorType)
    const incomplete = REGISTERED_CONNECTORS.filter(
      (entry) =>
        (entry.transport === 'http' && sourceEndpointOf(entry.connectorType) === null) ||
        connectors.connectorFor({
          ...source(entry.connectorType),
          kind: entry.kind,
          ...(entry.connectorType === 'artificial-analysis-free'
            ? { scope: { kind: 'organization', organizationId: 'org-1' } as const }
            : {}),
        }) === null,
    )

    // Assert
    expect(new Set(types).size).toBe(types.length)
    expect(incomplete).toEqual([])
    expect(REGISTERED_CONNECTORS).toContainEqual({
      connectorType: 'inferencex-benchmarks',
      kind: 'throughput',
      group: 'benchmarks',
      transport: 'http',
    })
    expect(REGISTERED_CONNECTORS).toContainEqual({
      connectorType: 'frankfurter-ecb-rates',
      kind: 'fx',
      group: 'exchange-rates',
      transport: 'http',
    })
    expect(REGISTERED_CONNECTORS).toContainEqual({
      connectorType: 'aws-price-list',
      kind: 'price',
      group: 'gpu-rental',
      transport: 'sdk',
    })
  })
})
