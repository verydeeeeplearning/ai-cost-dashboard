import type { CatalogSourceRecord } from '@/application/platform/ports/ingestion'
import type {
  SourceConnector,
  SourceConnectorResolver,
} from '@/application/platform/ports/source-connector'
import { AwsPricingConnector } from './aws/aws-pricing-connector'
import { SdkPricingClient } from './aws/sdk-pricing-client'
import { AzurePricesConnector } from './azure/azure-prices-connector'
import { SourceHttpClient, type SourceHttpClientOptions } from './http/source-http-client'
import { InferenceXSourceConnector } from './inferencex/inferencex-source-connector'
import { AnthropicPricingConnector } from './official/anthropic-pricing-connector'
import { OpenAiPricingConnector } from './official/openai-pricing-connector'
import { OpenRouterConnector } from './openrouter/openrouter-connector'
import { sourceEndpointOf } from './source-registry'

const FACTORIES: Readonly<Record<string, (http: SourceHttpClient) => SourceConnector>> = {
  'openrouter-models': (http) => new OpenRouterConnector(http),
  'azure-retail-prices': (http) => new AzurePricesConnector(http),
  'anthropic-pricing-page': (http) => new AnthropicPricingConnector(http),
  'openai-pricing-page': (http) => new OpenAiPricingConnector(http),
  'inferencex-benchmarks': (http) => new InferenceXSourceConnector(http),
}

/**
 * 출처 행의 커넥터 종류로 서버 등록부의 요청 범위와 커넥터를 만든다. 등록부에 없는 종류(파일 입력 출처 포함)는
 * 자동 수집 대상이 아니므로 null이다.
 */
export class RegisteredSourceConnectors implements SourceConnectorResolver {
  constructor(private readonly options: SourceHttpClientOptions = {}) {}

  connectorFor(source: CatalogSourceRecord): SourceConnector | null {
    // AWS는 HTTP 등록 범위 대신 공식 SDK와 등록부의 호출 리전을 사용한다.
    if (source.connectorType === 'aws-price-list')
      return new AwsPricingConnector(new SdkPricingClient())
    const endpoint = sourceEndpointOf(source.connectorType)
    const factory = Object.hasOwn(FACTORIES, source.connectorType)
      ? FACTORIES[source.connectorType]
      : undefined
    if (endpoint === null || factory === undefined) return null
    return factory(new SourceHttpClient(endpoint, this.options))
  }
}
