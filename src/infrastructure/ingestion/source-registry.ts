import type { SourceEndpoint } from './http/source-http-client'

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
    origin: 'https://prices.azure.com',
    pathPrefixes: Object.freeze(['/api/retail/prices']),
  }),
})

/** 등록한 커넥터 종류의 요청 범위다. 등록하지 않은 종류는 null이다. */
export function sourceEndpointOf(connectorType: string): SourceEndpoint | null {
  return Object.hasOwn(SOURCE_ENDPOINTS, connectorType)
    ? (SOURCE_ENDPOINTS[connectorType] ?? null)
    : null
}
