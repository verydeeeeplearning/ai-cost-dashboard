import type { RawBillingRow } from './billing-file-parser'

/** 공급업체 비용 API를 지원하는 공급업체다(D3 기본안). */
export const BILLING_API_PROVIDERS = ['openai', 'anthropic'] as const
export type BillingApiProvider = (typeof BILLING_API_PROVIDERS)[number]

/**
 * 운영자가 서버 등록부에 등록한 청구 연결이다(D7). 키 원문과 환경 변수 이름은 포함하지 않으며, 키가 설정되었는지만
 * credentialConfigured로 알린다.
 */
export interface RegisteredBillingConnection {
  readonly alias: string
  readonly organizationId: string
  readonly provider: BillingApiProvider
  readonly externalAccountId: string
  readonly allowedDimensions: readonly string[]
  readonly credentialConfigured: boolean
}

/** 서버 등록부다. 애플리케이션은 alias로 등록 정보만 읽고, 키는 서버 어댑터가 직접 사용한다. */
export interface BillingConnectionRegistry {
  find(alias: string): RegisteredBillingConnection | null
  /** 실제 공급업체 API 수집을 허용하는 배포인지다. 미리보기 배포는 허용하지 않는다. */
  liveSyncAllowed(): boolean
}

/** 저장한 청구 연결이다. */
export interface BillingConnectionRecord {
  readonly id: string
  readonly organizationId: string
  readonly sourceId: string
  readonly provider: BillingApiProvider
  readonly alias: string
  readonly externalAccountId: string
  readonly allowedDimensions: readonly string[]
  readonly enabled: boolean
  readonly version: number
  readonly lastCheckedAt: Date | null
  readonly lastSuccessAt: Date | null
  readonly lastErrorCode: string | null
  readonly createdBy: string
  readonly createdAt: Date
}

export interface BillingConnectionRepository {
  /** 연결 1개의 청구 API 출처(billing_api)를 만든다. */
  insertApiSource(input: {
    readonly id: string
    readonly organizationId: string
    readonly provider: BillingApiProvider
  }): Promise<void>
  insertConnection(record: BillingConnectionRecord): Promise<void>
  findConnectionOrganization(id: string): Promise<string | null>
  findConnection(organizationId: string, id: string): Promise<BillingConnectionRecord | null>
  lockConnection(organizationId: string, id: string): Promise<BillingConnectionRecord | null>
  findConnectionByAlias(alias: string): Promise<BillingConnectionRecord | null>
  listConnections(organizationId: string): Promise<readonly BillingConnectionRecord[]>
  /** 조직 ID를 지정하면 그 조직의 연결 수, null이면 전체 연결 수다. */
  countConnections(organizationId: string | null): Promise<number>
  updateConnection(
    id: string,
    input: {
      readonly enabled: boolean
      readonly allowedDimensions: readonly string[]
      readonly version: number
      readonly at: Date
    },
  ): Promise<void>
  recordCheck(
    id: string,
    input: { readonly at: Date; readonly success: boolean; readonly errorCode: string | null },
  ): Promise<void>
}

/** 공급업체 비용·사용량 API 1쪽의 요청이다. 기간은 [start, end) UTC 날짜다. */
export interface BillingApiRequest {
  readonly alias: string
  readonly provider: BillingApiProvider
  readonly externalAccountId: string
  readonly recordKind: 'cost' | 'usage'
  readonly start: string
  readonly end: string
  /** 연결이 허용한 그룹 차원이다. 어댑터는 이 차원만 요청한다. */
  readonly dimensions: readonly string[]
  /** 이전 쪽이 준 다음 페이지 토큰이다. 첫 쪽은 null이다. */
  readonly page: string | null
}

/** 공급업체 API 1쪽의 원문과 공통 실적 행이다. 행은 공통 CSV와 같은 필드로 만든다. */
export interface BillingApiPage {
  /** 원문 근거에 기록하는 주소다. 조회 문자열을 제외한다. */
  readonly evidenceUrl: string
  readonly bytes: Uint8Array
  readonly observedAt: Date
  readonly metadata: Readonly<Record<string, string | number>>
  readonly rows: readonly RawBillingRow[]
  readonly nextPage: string | null
}

/**
 * 공급업체 비용·사용량 API 어댑터다. 키는 서버 등록부에서 alias로 직접 읽고, 실패는 SourceConnectorError로 알린다.
 * 오류 메시지와 행에는 키 원문을 넣지 않는다.
 */
export interface BillingApiConnector {
  fetchPage(request: BillingApiRequest): Promise<BillingApiPage>
}
