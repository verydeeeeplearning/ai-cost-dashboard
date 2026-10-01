import candidateModels from '../reference-data/benchmarks/candidate-models.json'
import { MODELS_DEV_EVIDENCE_MAX_BYTES } from '@/domain/platform/catalog/source-evidence'
import type { SourceEndpoint } from './http/source-http-client'

export const AZURE_RETAIL_PRICES_ORIGIN = 'https://prices.azure.com'

/** Azure에서 수집하는 GPU VM SKU다. GPU 수는 SKU 공개 사양이며, 응답에서 추정하지 않는다. */
export interface AzureGpuSku {
  readonly armSkuName: string
  readonly hardwareId: string
  readonly gpusPerUnit: number
}

export const AZURE_GPU_SKUS: readonly AzureGpuSku[] = Object.freeze([
  { armSkuName: 'Standard_ND96isr_H100_v5', hardwareId: 'h100', gpusPerUnit: 8 },
  { armSkuName: 'Standard_ND96isr_H200_v5', hardwareId: 'h200', gpusPerUnit: 8 },
  { armSkuName: 'Standard_ND96amsr_A100_v4', hardwareId: 'a100', gpusPerUnit: 8 },
  { armSkuName: 'Standard_ND96isr_MI300X_v5', hardwareId: 'mi300x', gpusPerUnit: 8 },
  { armSkuName: 'Standard_ND128isr_NDR_GB200_v6', hardwareId: 'gb200', gpusPerUnit: 4 },
])

/**
 * Azure에서 수집하는 리전이다. 기존 GPU 가격 목록의 리전과 아시아 가격 기준 도시(서울 koreacentral, 도쿄 japaneast,
 * 싱가포르 southeastasia)의 리전이다.
 */
export const AZURE_REGIONS: readonly string[] = Object.freeze([
  'eastus',
  'eastus2',
  'koreacentral',
  'japaneast',
  'southeastasia',
])

/** AWS 가격 API(GetProducts)를 호출하는 리전이다. 가격 API는 일부 리전에서만 제공하며, 제품 리전과 다르다. */
export const AWS_PRICING_CALL_REGION = 'us-east-1'

/** AWS에서 수집하는 GPU 인스턴스다. GPU 수는 인스턴스 공개 사양이며, 응답에서 추정하지 않는다. */
export interface AwsGpuInstance {
  readonly instanceType: string
  readonly hardwareId: string
  readonly gpusPerUnit: number
}

export const AWS_GPU_INSTANCES: readonly AwsGpuInstance[] = Object.freeze([
  { instanceType: 'p5.48xlarge', hardwareId: 'h100', gpusPerUnit: 8 },
  { instanceType: 'p5e.48xlarge', hardwareId: 'h200', gpusPerUnit: 8 },
  { instanceType: 'p4d.24xlarge', hardwareId: 'a100', gpusPerUnit: 8 },
])

/** AWS에서 수집하는 제품 리전이다(계획 기본안: 서울, 싱가포르). 실제 공급 여부는 연결 시험에서 확인한다. */
export const AWS_PRODUCT_REGIONS: readonly string[] = Object.freeze([
  'ap-northeast-2',
  'ap-southeast-1',
])

export const INFERENCEX_ORIGIN = 'https://inferencex.semianalysis.com'

/** InferenceX에서 수집하는 모델이다. 자체 운영 후보 모델 목록(2C-H 4-0)의 모델 키와 표시 이름을 사용한다. */
export interface InferenceXModel {
  readonly key: string
  readonly name: string
}

export const INFERENCEX_MODELS: readonly InferenceXModel[] = Object.freeze(
  candidateModels.candidates.map((candidate) =>
    Object.freeze({ key: candidate.benchmarkModelKey, name: candidate.benchmarkModelName }),
  ),
)

/** InferenceX에서 곡선을 만드는 GPU다(2C 계획의 등록 GPU). 실제 측정 자료가 있는지는 수집 결과로 구분한다. */
export const INFERENCEX_HARDWARE: readonly string[] = Object.freeze([
  'h100',
  'h200',
  'b200',
  'b300',
  'gb200',
  'gb300',
  'mi300x',
  'mi325x',
  'mi350x',
  'mi355x',
])

/**
 * 서버 출처 등록부다. 출처 행의 connectorType만 이 등록부의 키로 사용하고, 요청 origin, 경로, 키 참조는 이
 * 파일에서만 정한다. 따라서 DB 행, 사용자 입력, 외부 응답은 요청 주소나 서버 환경 변수를 선택하지 못한다.
 */
const SOURCE_ENDPOINTS: Readonly<Record<string, SourceEndpoint>> = Object.freeze({
  'artificial-analysis-free': Object.freeze({
    origin: 'https://artificialanalysis.ai',
    pathPrefixes: Object.freeze(['/api/v2/language/models/free']),
    credential: Object.freeze({ header: 'x-api-key', envVar: 'ARTIFICIAL_ANALYSIS_API_KEY' }),
  }),
  'epoch-model-performance': Object.freeze({
    origin: 'https://epoch.ai',
    pathPrefixes: Object.freeze(['/data/benchmark_data.zip']),
  }),
  'openrouter-models': Object.freeze({
    origin: 'https://openrouter.ai',
    pathPrefixes: Object.freeze(['/api/v1/models']),
  }),
  'azure-retail-prices': Object.freeze({
    origin: AZURE_RETAIL_PRICES_ORIGIN,
    pathPrefixes: Object.freeze(['/api/retail/prices']),
  }),
  'anthropic-pricing-page': Object.freeze({
    origin: 'https://platform.claude.com',
    pathPrefixes: Object.freeze(['/docs/en/about-claude/pricing.md']),
  }),
  'openai-pricing-page': Object.freeze({
    origin: 'https://developers.openai.com',
    pathPrefixes: Object.freeze(['/api/docs/pricing.md']),
  }),
  'deepinfra-models': Object.freeze({
    origin: 'https://api.deepinfra.com',
    pathPrefixes: Object.freeze(['/models/list']),
  }),
  'novita-models': Object.freeze({
    origin: 'https://api.novita.ai',
    pathPrefixes: Object.freeze(['/v3/openai/models']),
  }),
  'cerebras-models': Object.freeze({
    origin: 'https://api.cerebras.ai',
    pathPrefixes: Object.freeze(['/public/v1/models']),
  }),
  'sambanova-models': Object.freeze({
    origin: 'https://api.sambanova.ai',
    pathPrefixes: Object.freeze(['/v1/models']),
  }),
  'gemini-pricing-page': Object.freeze({
    origin: 'https://ai.google.dev',
    pathPrefixes: Object.freeze(['/gemini-api/docs/pricing.md.txt']),
  }),
  'xai-models-page': Object.freeze({
    origin: 'https://docs.x.ai',
    pathPrefixes: Object.freeze(['/developers/models.md']),
  }),
  'cloudflare-workers-ai-pricing': Object.freeze({
    origin: 'https://developers.cloudflare.com',
    pathPrefixes: Object.freeze(['/workers-ai/platform/pricing/index.md']),
  }),
  'azure-foundry-prices': Object.freeze({
    origin: AZURE_RETAIL_PRICES_ORIGIN,
    pathPrefixes: Object.freeze(['/api/retail/prices']),
  }),
  'aws-bedrock-price-list': Object.freeze({
    origin: 'https://pricing.us-east-1.amazonaws.com',
    pathPrefixes: Object.freeze(['/offers/v1.0/aws/AmazonBedrock']),
  }),
  'oci-price-list': Object.freeze({
    origin: 'https://apexapps.oracle.com',
    pathPrefixes: Object.freeze(['/pls/apex/cetools/api/v1/products']),
  }),
  'oci-gpu-price-list': Object.freeze({
    origin: 'https://apexapps.oracle.com',
    pathPrefixes: Object.freeze(['/pls/apex/cetools/api/v1/products']),
  }),
  'aws-ec2-on-demand-prices': Object.freeze({
    origin: 'https://b0.p.awsstatic.com',
    pathPrefixes: Object.freeze([
      '/pricing/2.0/meteredUnitMaps/ec2/USD/current/ec2-ondemand-without-sec-sel',
    ]),
  }),
  'verda-instance-types': Object.freeze({
    origin: 'https://api.verda.com',
    pathPrefixes: Object.freeze(['/v1/instance-types']),
  }),
  'vultr-plans-metal': Object.freeze({
    origin: 'https://api.vultr.com',
    pathPrefixes: Object.freeze(['/v2/plans-metal']),
  }),
  'coreweave-pricing-page': Object.freeze({
    origin: 'https://www.coreweave.com',
    pathPrefixes: Object.freeze(['/pricing']),
  }),
  'nebius-pricing-page': Object.freeze({
    origin: 'https://nebius.com',
    pathPrefixes: Object.freeze(['/prices']),
  }),
  'crusoe-pricing-page': Object.freeze({
    origin: 'https://www.crusoe.ai',
    pathPrefixes: Object.freeze(['/cloud/pricing']),
  }),
  'digitalocean-gpu-pricing-page': Object.freeze({
    origin: 'https://www.digitalocean.com',
    pathPrefixes: Object.freeze(['/pricing/gpu-droplets']),
  }),
  'hyperstack-pricing-page': Object.freeze({
    origin: 'https://www.hyperstack.cloud',
    pathPrefixes: Object.freeze(['/gpu-pricing']),
  }),
  'hot-aisle-pricing-page': Object.freeze({
    origin: 'https://hotaisle.xyz',
    pathPrefixes: Object.freeze(['/pricing']),
  }),
  'runpod-pricing-page': Object.freeze({
    origin: 'https://www.runpod.io',
    pathPrefixes: Object.freeze(['/pricing']),
  }),
  'google-cloud-gpu-pricing-page': Object.freeze({
    origin: 'https://cloud.google.com',
    pathPrefixes: Object.freeze(['/products/compute/pricing/accelerator-optimized']),
    // 가격 페이지가 약 6MB이므로 기본 한도(5MiB) 대신 8MiB를 적용한다.
    maxBytes: 8 * 1024 * 1024,
  }),
  'inferencex-benchmarks': Object.freeze({
    origin: INFERENCEX_ORIGIN,
    pathPrefixes: Object.freeze(['/api/v1/benchmarks']),
  }),
  // ECB 전용 환율(2C 6-1)의 요청 범위다. 요청 주소에 providers=ECB를 고정한다.
  'frankfurter-ecb-rates': Object.freeze({
    origin: 'https://api.frankfurter.dev',
    pathPrefixes: Object.freeze(['/v2/rates']),
  }),
  // 집계기 교차 검증(2D 7-4)의 요청 범위다. models.dev는 모델 메타데이터 후보도 만들며 계산 가격 후보는 만들지 않는다.
  'models-dev-api': Object.freeze({
    origin: 'https://models.dev',
    pathPrefixes: Object.freeze(['/api.json']),
    // 응답이 약 5.3MB이므로 기본 한도(5MiB) 대신 8MiB를 적용한다.
    maxBytes: MODELS_DEV_EVIDENCE_MAX_BYTES,
  }),
  'litellm-prices': Object.freeze({
    origin: 'https://raw.githubusercontent.com',
    pathPrefixes: Object.freeze(['/BerriAI/litellm/main/model_prices_and_context_window.json']),
    maxBytes: 8 * 1024 * 1024,
  }),
  'shadeform-instance-types': Object.freeze({
    origin: 'https://api.shadeform.ai',
    pathPrefixes: Object.freeze(['/v1/instances/types']),
  }),
})

/** 등록한 커넥터 종류의 요청 범위다. 등록하지 않은 종류는 null이다. */
export function sourceEndpointOf(connectorType: string): SourceEndpoint | null {
  return Object.hasOwn(SOURCE_ENDPOINTS, connectorType)
    ? (SOURCE_ENDPOINTS[connectorType] ?? null)
    : null
}
