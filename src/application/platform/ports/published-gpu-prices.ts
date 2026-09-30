import type { PriceRevision } from '@/domain/platform/catalog/price-revision'

/**
 * 공개 발행한 GPU 시간 가격의 읽기 포트다(2D 7-3). 공개 범위의 발행 릴리스에 포함된 gpu_hour 가격 개정만 반환하고,
 * 조직 계약 릴리스와 발행하지 않은 개정은 없는 것으로 본다.
 */
export interface PublishedGpuPriceReader {
  /** 공개 현재 버전이다. 아직 발행한 버전이 없으면 null이다. */
  currentPublicReleaseId(): Promise<string | null>
  /**
   * 공개 발행 릴리스의 GPU 시간 가격을 논리 키 순서로 반환한다. publishedAt은 릴리스의 발행 시각(ISO 8601)이다. 공개
   * 발행 릴리스가 아니면 null이다.
   */
  releaseGpuPrices(releaseId: string): Promise<{
    readonly publishedAt: string
    readonly prices: readonly PriceRevision[]
  } | null>
}
