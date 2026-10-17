/** 가격 릴리스와 함께 사용하는 성능·GPU 가격·모델 성능 자료의 ID다. */
export interface CompanionDataIds {
  readonly benchmarkSnapshotId: string
  readonly gpuPriceCatalogId: string
  readonly modelPerformanceSnapshotId: string | null
}

/** 새 견적이 사용하는 현재 자료 묶음의 ID다. */
export interface CurrentDataIds extends CompanionDataIds {
  readonly referenceDataSnapshotId?: string
  readonly exchangeRateRevisionId?: string
  readonly offline?: boolean
  readonly syncedAt?: string | null
  readonly lastCheckedAt?: string | null
  readonly priceReleaseId: string
}

/** 현재 자료 묶음을 조회한다. 조회하지 못하면 예외로 거부한다. */
export interface CurrentDataRepository {
  getCurrent(): Promise<CurrentDataIds>
}

/** 가격 릴리스와 함께 제공하는 자료의 현재 ID를 조회한다. */
export interface CompanionDataRepository {
  getCompanions(): Promise<CompanionDataIds>
}
