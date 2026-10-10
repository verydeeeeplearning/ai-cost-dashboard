import type {
  PublicEconomicKind,
  PublicEconomicReferenceMetadata,
  PublicEconomicCurrentAccess,
} from '@/domain/enterprise/public-economic-reference'

export interface PublicEconomicReferenceRequest {
  readonly kind: PublicEconomicKind
  readonly revisionId: string
  readonly itemId: string
  readonly expectedNormalizedHash?: string
}
export interface PublicEconomicSourceInventory {
  readonly kind: PublicEconomicKind
  readonly availability: 'fixed_reference' | 'not_captured'
  readonly revisions: readonly {
    readonly revisionId: string
    readonly itemCount: number
    readonly normalizedHash: string
  }[]
  readonly limitations: readonly string[]
}
/** 원천 실행 URL이 아닌 고정 ID만 받습니다. 값의 정규화·계산은 각 자료군의 소비자가 수행합니다. */
export interface PublicEconomicReferenceMetadataReader {
  list(): Promise<readonly PublicEconomicSourceInventory[]>
  readFixed(
    request: PublicEconomicReferenceRequest,
  ): Promise<PublicEconomicReferenceMetadata | null>
}
export interface PublicEconomicReferenceAccessReader {
  readCurrent(
    reference: PublicEconomicReferenceMetadata,
  ): Promise<Omit<PublicEconomicCurrentAccess, 'at'>>
}
