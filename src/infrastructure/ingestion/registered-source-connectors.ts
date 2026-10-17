import type { CatalogSourceRecord } from '@/application/platform/ports/ingestion'
import type {
  SourceConnector,
  SourceConnectorResolver,
} from '@/application/platform/ports/source-connector'
import { AwsPricingConnector } from './aws/aws-pricing-connector'
import { BedrockPriceListConnector } from './aws/bedrock-price-list-connector'
import { SdkPricingClient } from './aws/sdk-pricing-client'
import { AzureFoundryPricesConnector } from './azure/azure-foundry-prices-connector'
import { AzurePricesConnector } from './azure/azure-prices-connector'
import { OciGpuPricesConnector } from './gpu/oci-gpu-prices-connector'
import { AwsEc2OnDemandConnector } from './gpu/aws-ec2-on-demand-connector'
import { VerdaInstanceTypesConnector } from './gpu/verda-instance-types-connector'
import { VultrMetalPlansConnector } from './gpu/vultr-metal-plans-connector'
import { CoreWeavePricingConnector } from './gpu/coreweave-pricing-connector'
import { NebiusPricingConnector } from './gpu/nebius-pricing-connector'
import { CrusoePricingConnector } from './gpu/crusoe-pricing-connector'
import { DigitalOceanGpuPricingConnector } from './gpu/digitalocean-gpu-pricing-connector'
import { HyperstackPricingConnector } from './gpu/hyperstack-pricing-connector'
import { HotAislePricingConnector } from './gpu/hot-aisle-pricing-connector'
import { RunPodPricingConnector } from './gpu/runpod-pricing-connector'
import { GoogleCloudGpuPricingConnector } from './gpu/google-cloud-gpu-pricing-connector'
import { FrankfurterEcbConnector } from './fx/frankfurter-ecb-connector'
import {
  FixedPublicEcbConnector,
  FIXED_PUBLIC_ECB_CONNECTOR,
  fixedPublicEcbRevisionOfSource,
} from './fx/fixed-public-ecb-connector'
import { SourceHttpClient, type SourceHttpClientOptions } from './http/source-http-client'
import { DeepInfraConnector } from './inference/deepinfra-connector'
import { NovitaConnector } from './inference/novita-connector'
import {
  CEREBRAS_MODELS,
  SAMBANOVA_MODELS,
  TokenPriceListConnector,
} from './inference/token-price-list-connector'
import { InferenceXSourceConnector } from './inferencex/inferencex-source-connector'
import { OciGenerativeAiConnector } from './oci/oci-generative-ai-connector'
import { AnthropicPricingConnector } from './official/anthropic-pricing-connector'
import { CloudflarePricingConnector } from './official/cloudflare-pricing-connector'
import { GeminiPricingConnector } from './official/gemini-pricing-connector'
import { OpenAiPricingConnector } from './official/openai-pricing-connector'
import { XaiModelsConnector } from './official/xai-models-connector'
import { OpenRouterConnector } from './openrouter/openrouter-connector'
import { sourceEndpointOf } from './source-registry'
import { ModelsDevFeed } from './aggregators/models-dev-feed'
import { EpochPerformanceSourceConnector } from './epoch/source-connector'
import { ArtificialAnalysisFreeConnector } from './artificial-analysis/free-connector'
import { createScraplingFetch, htmlSourceOf } from './html/scrapling-fetch'

/** 예약 수집의 출처 그룹이다. 그룹마다 예약 작업 1개가 실행한다(2D 7-4). */
export type SourceGroup =
  'inference-api' | 'gpu-rental' | 'aggregators' | 'benchmarks' | 'exchange-rates'

/**
 * 등록한 커넥터 1개다. kind는 출처 행의 종류(가격, 성능, 환율)이고, transport는 요청 방식이다. HTTP 커넥터는 서버
 * 등록부(`source-registry.ts`)의 요청 범위만 사용하고, SDK 커넥터는 공식 SDK와 등록부의 호출 리전을 사용한다.
 */
export interface RegisteredConnector {
  readonly connectorType: string
  readonly kind: 'model' | 'model_performance' | 'price' | 'throughput' | 'fx'
  readonly group: SourceGroup
  readonly transport: 'http' | 'sdk'
}

interface ConnectorEntry extends RegisteredConnector {
  readonly create: (http: SourceHttpClient | null) => SourceConnector
}

const http = (client: SourceHttpClient | null): SourceHttpClient => {
  if (client === null) throw new Error('HTTP 커넥터에는 등록 범위의 클라이언트가 필요하다.')
  return client
}

/** 수집 출처 등록부다. 커넥터 종류, 출처 그룹, 요청 방식, 생성 함수를 이 목록 1곳에서 관리한다. */
const ENTRIES: readonly ConnectorEntry[] = Object.freeze([
  {
    connectorType: 'artificial-analysis-free',
    kind: 'model_performance',
    group: 'benchmarks',
    transport: 'http',
    create: (client) => new ArtificialAnalysisFreeConnector(http(client)),
  },
  {
    connectorType: 'epoch-model-performance',
    kind: 'model_performance',
    group: 'benchmarks',
    transport: 'http',
    create: (client) => new EpochPerformanceSourceConnector(http(client)),
  },
  {
    connectorType: 'models-dev-api',
    kind: 'model',
    group: 'aggregators',
    transport: 'http',
    create: (client) => new ModelsDevFeed(http(client)),
  },
  {
    connectorType: 'openrouter-models',
    kind: 'price',
    group: 'aggregators',
    transport: 'http',
    create: (client) => new OpenRouterConnector(http(client)),
  },
  {
    connectorType: 'azure-retail-prices',
    kind: 'price',
    group: 'gpu-rental',
    transport: 'http',
    create: (client) => new AzurePricesConnector(http(client)),
  },
  {
    connectorType: 'aws-price-list',
    kind: 'price',
    group: 'gpu-rental',
    transport: 'sdk',
    create: () => new AwsPricingConnector(new SdkPricingClient()),
  },
  {
    connectorType: 'anthropic-pricing-page',
    kind: 'price',
    group: 'inference-api',
    transport: 'http',
    create: (client) => new AnthropicPricingConnector(http(client)),
  },
  {
    connectorType: 'openai-pricing-page',
    kind: 'price',
    group: 'inference-api',
    transport: 'http',
    create: (client) => new OpenAiPricingConnector(http(client)),
  },
  {
    connectorType: 'deepinfra-models',
    kind: 'price',
    group: 'inference-api',
    transport: 'http',
    create: (client) => new DeepInfraConnector(http(client)),
  },
  {
    connectorType: 'novita-models',
    kind: 'price',
    group: 'inference-api',
    transport: 'http',
    create: (client) => new NovitaConnector(http(client)),
  },
  {
    connectorType: 'cerebras-models',
    kind: 'price',
    group: 'inference-api',
    transport: 'http',
    create: (client) => new TokenPriceListConnector(CEREBRAS_MODELS, http(client)),
  },
  {
    connectorType: 'sambanova-models',
    kind: 'price',
    group: 'inference-api',
    transport: 'http',
    create: (client) => new TokenPriceListConnector(SAMBANOVA_MODELS, http(client)),
  },
  {
    connectorType: 'gemini-pricing-page',
    kind: 'price',
    group: 'inference-api',
    transport: 'http',
    create: (client) => new GeminiPricingConnector(http(client)),
  },
  {
    connectorType: 'xai-models-page',
    kind: 'price',
    group: 'inference-api',
    transport: 'http',
    create: (client) => new XaiModelsConnector(http(client)),
  },
  {
    connectorType: 'cloudflare-workers-ai-pricing',
    kind: 'price',
    group: 'inference-api',
    transport: 'http',
    create: (client) => new CloudflarePricingConnector(http(client)),
  },
  {
    connectorType: 'aws-bedrock-price-list',
    kind: 'price',
    group: 'inference-api',
    transport: 'http',
    create: (client) => new BedrockPriceListConnector(http(client)),
  },
  {
    connectorType: 'azure-foundry-prices',
    kind: 'price',
    group: 'inference-api',
    transport: 'http',
    create: (client) => new AzureFoundryPricesConnector(http(client)),
  },
  {
    connectorType: 'oci-price-list',
    kind: 'price',
    group: 'inference-api',
    transport: 'http',
    create: (client) => new OciGenerativeAiConnector(http(client)),
  },
  {
    connectorType: 'oci-gpu-price-list',
    kind: 'price',
    group: 'gpu-rental',
    transport: 'http',
    create: (client) => new OciGpuPricesConnector(http(client)),
  },
  {
    connectorType: 'aws-ec2-on-demand-prices',
    kind: 'price',
    group: 'gpu-rental',
    transport: 'http',
    create: (client) => new AwsEc2OnDemandConnector(http(client)),
  },
  {
    connectorType: 'verda-instance-types',
    kind: 'price',
    group: 'gpu-rental',
    transport: 'http',
    create: (client) => new VerdaInstanceTypesConnector(http(client)),
  },
  {
    connectorType: 'vultr-plans-metal',
    kind: 'price',
    group: 'gpu-rental',
    transport: 'http',
    create: (client) => new VultrMetalPlansConnector(http(client)),
  },
  {
    connectorType: 'coreweave-pricing-page',
    kind: 'price',
    group: 'gpu-rental',
    transport: 'http',
    create: (client) => new CoreWeavePricingConnector(http(client)),
  },
  {
    connectorType: 'nebius-pricing-page',
    kind: 'price',
    group: 'gpu-rental',
    transport: 'http',
    create: (client) => new NebiusPricingConnector(http(client)),
  },
  {
    connectorType: 'crusoe-pricing-page',
    kind: 'price',
    group: 'gpu-rental',
    transport: 'http',
    create: (client) => new CrusoePricingConnector(http(client)),
  },
  {
    connectorType: 'digitalocean-gpu-pricing-page',
    kind: 'price',
    group: 'gpu-rental',
    transport: 'http',
    create: (client) => new DigitalOceanGpuPricingConnector(http(client)),
  },
  {
    connectorType: 'hyperstack-pricing-page',
    kind: 'price',
    group: 'gpu-rental',
    transport: 'http',
    create: (client) => new HyperstackPricingConnector(http(client)),
  },
  {
    connectorType: 'hot-aisle-pricing-page',
    kind: 'price',
    group: 'gpu-rental',
    transport: 'http',
    create: (client) => new HotAislePricingConnector(http(client)),
  },
  {
    connectorType: 'runpod-pricing-page',
    kind: 'price',
    group: 'gpu-rental',
    transport: 'http',
    create: (client) => new RunPodPricingConnector(http(client)),
  },
  {
    connectorType: 'google-cloud-gpu-pricing-page',
    kind: 'price',
    group: 'gpu-rental',
    transport: 'http',
    create: (client) => new GoogleCloudGpuPricingConnector(http(client)),
  },
  {
    connectorType: 'inferencex-benchmarks',
    kind: 'throughput',
    group: 'benchmarks',
    transport: 'http',
    create: (client) => new InferenceXSourceConnector(http(client)),
  },
  {
    connectorType: 'frankfurter-ecb-rates',
    kind: 'fx',
    group: 'exchange-rates',
    transport: 'http',
    create: (client) => new FrankfurterEcbConnector(http(client)),
  },
] satisfies ConnectorEntry[])

/** 등록한 커넥터 목록이다. 생성 함수는 포함하지 않는다. */
export const REGISTERED_CONNECTORS: readonly RegisteredConnector[] = Object.freeze(
  ENTRIES.map(({ connectorType, kind, group, transport }) =>
    Object.freeze({ connectorType, kind, group, transport }),
  ),
)

/**
 * 출처 행의 커넥터 종류로 서버 등록부의 요청 범위와 커넥터를 만든다. 등록부에 없는 종류(파일 입력 출처 포함)는
 * 자동 수집 대상이 아니므로 null이다.
 */
export class RegisteredSourceConnectors implements SourceConnectorResolver {
  constructor(private readonly options: SourceHttpClientOptions = {}) {}

  connectorFor(source: CatalogSourceRecord): SourceConnector | null {
    if (source.connectorType === FIXED_PUBLIC_ECB_CONNECTOR)
      return source.scope.kind === 'public' && source.kind === 'fx'
        ? new FixedPublicEcbConnector(fixedPublicEcbRevisionOfSource(source.id))
        : null
    if (
      source.connectorType === 'artificial-analysis-free' &&
      (source.scope.kind !== 'organization' || source.kind !== 'model_performance')
    )
      return null
    const entry = ENTRIES.find(({ connectorType }) => connectorType === source.connectorType)
    if (entry === undefined) return null
    if (entry.transport === 'sdk') return entry.create(null)
    const endpoint = sourceEndpointOf(entry.connectorType)
    if (endpoint === null) return null
    const fetch =
      this.options.fetch ??
      (htmlSourceOf(entry.connectorType) === null
        ? undefined
        : createScraplingFetch(entry.connectorType, this.options.env))
    return entry.create(new SourceHttpClient(endpoint, { ...this.options, fetch }))
  }
}
