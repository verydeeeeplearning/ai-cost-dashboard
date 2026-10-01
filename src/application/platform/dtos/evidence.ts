import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import type { CatalogSourceRecord } from '@/application/platform/ports/ingestion'

/** 원문 근거의 안전한 요약이다. 원문 바이트, 응답 머리글 전체, 인증 정보는 포함하지 않는다. */
export interface EvidenceSummaryDto {
  readonly id: string
  readonly scope: ReferenceScope
  readonly sourceKind: CatalogSourceRecord['kind']
  readonly sourceUrl: string
  readonly rawHash: string
  readonly byteLength: number
  readonly contentType: string
  readonly observedAt: string
  readonly parserVersion: string
  readonly published: boolean
}

/** 원문 파일이다. HTTP 어댑터는 attachment와 nosniff로 전송한다. */
export interface EvidenceFileDto {
  readonly evidence: EvidenceSummaryDto
  readonly fileName: string
  readonly contentType: string
  readonly bytes: Uint8Array
}
