import type { CurrentDataIds } from '@/application/ports/current-data-repository'

/**
 * 새 견적이 사용하는 현재 자료 묶음이다. 환율은 가격 릴리스에 포함하므로, 환율 개정 ID는 가격 릴리스 ID로 정한다.
 * source가 fallback이면 발행 자료를 조회하지 못해 번들 자료를 사용한 것이고, fallbackReason에 사유 코드를 기록한다.
 */
export interface CurrentDataBundleDto extends CurrentDataIds {
  readonly exchangeRateRevisionId: string
  readonly source: 'published' | 'fallback'
  readonly fallbackReason: string | null
}

export function currentDataBundleDto(
  ids: CurrentDataIds,
  fallbackReason: string | null = null,
): CurrentDataBundleDto {
  return {
    priceReleaseId: ids.priceReleaseId,
    benchmarkSnapshotId: ids.benchmarkSnapshotId,
    gpuPriceCatalogId: ids.gpuPriceCatalogId,
    modelPerformanceSnapshotId: ids.modelPerformanceSnapshotId,
    exchangeRateRevisionId: ids.exchangeRateRevisionId ?? `release:${ids.priceReleaseId}`,
    ...(ids.referenceDataSnapshotId
      ? { referenceDataSnapshotId: ids.referenceDataSnapshotId }
      : {}),
    ...(ids.offline !== undefined
      ? {
          offline: ids.offline,
          syncedAt: ids.syncedAt ?? null,
          lastCheckedAt: ids.lastCheckedAt ?? null,
        }
      : {}),
    source: fallbackReason === null ? 'published' : 'fallback',
    fallbackReason,
  }
}
