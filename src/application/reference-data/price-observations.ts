import type { PriceRevision, ReferenceScope } from '@/domain/platform/catalog/price-revision'

export interface PriceObservationEvidence {
  readonly id: string
  readonly sourceUrl: string
  readonly observedAt: string
  readonly rawHash: string
}
/** 발행에 고정한 가격과 근거다. 계산 대안의 등록 여부와 독립적으로 조회한다. */
export interface PriceObservation {
  readonly price: PriceRevision
  readonly evidence: readonly PriceObservationEvidence[]
}
export interface PublishedPriceObservationData {
  readonly releaseId: string
  readonly scope: ReferenceScope
  readonly observations: readonly PriceObservation[]
  readonly contentHash: string
}
