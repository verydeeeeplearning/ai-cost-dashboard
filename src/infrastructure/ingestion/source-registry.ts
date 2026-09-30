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

/** Azure에서 수집하는 리전이다. 기존 GPU 가격 목록의 리전과 한국·싱가포르 리전이다. */
export const AZURE_REGIONS: readonly string[] = Object.freeze([
  'eastus',
  'eastus2',
  'koreacentral',
  'southeastasia',
])

/**
 * 서버 출처 등록부다. 출처 행의 connectorType만 이 등록부의 키로 사용하고, 요청 origin, 경로, 키 참조는 이
 * 파일에서만 정한다. 따라서 DB 행, 사용자 입력, 외부 응답은 요청 주소나 서버 환경 변수를 선택하지 못한다.
 */
const SOURCE_ENDPOINTS: Readonly<Record<string, SourceEndpoint>> = Object.freeze({
  'openrouter-models': Object.freeze({
    origin: 'https://openrouter.ai',
    pathPrefixes: Object.freeze(['/api/v1/models']),
  }),
  'azure-retail-prices': Object.freeze({
    origin: AZURE_RETAIL_PRICES_ORIGIN,
    pathPrefixes: Object.freeze(['/api/retail/prices']),
  }),
})

/** 등록한 커넥터 종류의 요청 범위다. 등록하지 않은 종류는 null이다. */
export function sourceEndpointOf(connectorType: string): SourceEndpoint | null {
  return Object.hasOwn(SOURCE_ENDPOINTS, connectorType)
    ? (SOURCE_ENDPOINTS[connectorType] ?? null)
    : null
}
