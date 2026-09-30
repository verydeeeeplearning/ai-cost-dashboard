import type { PriceDimension, PriceRevision } from '@/domain/platform/catalog/price-revision'

/**
 * 공개 발행한 가격의 읽기 포트다(2D 7-3, 7-4). 공개 범위의 발행 릴리스에 포함된 가격 개정만 반환하고, 조직 계약
 * 릴리스와 발행하지 않은 개정은 없는 것으로 본다. GPU 가격 목록은 gpu_hour만, 집계기 교차 검증은 토큰 단가와
 * gpu_hour를 읽는다.
 */
export interface PublishedPriceReader {
  /** 공개 현재 버전이다. 아직 발행한 버전이 없으면 null이다. */
  currentPublicReleaseId(): Promise<string | null>
  /**
   * 공개 발행 릴리스에서 지정한 과금 항목의 가격을 논리 키 순서로 반환한다. publishedAt은 릴리스의 발행 시각(ISO
   * 8601)이다. 공개 발행 릴리스가 아니면 null이다.
   */
  releasePrices(
    releaseId: string,
    dimensions: readonly PriceDimension[],
  ): Promise<{
    readonly publishedAt: string
    readonly prices: readonly PriceRevision[]
  } | null>
}
