import { currentDataBundleDto, type CurrentDataBundleDto } from '@/application/dtos/current-data'
import { ApplicationError } from '@/application/errors'
import type { BenchmarkRepository } from '@/application/ports/benchmark-repository'
import type { CurrentDataRepository } from '@/application/ports/current-data-repository'
import type { GpuPriceCatalogRepository } from '@/application/ports/gpu-price-catalog-repository'
import type { ModelPerformanceRepository } from '@/application/ports/model-performance-repository'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'

export interface ResolveCurrentDataBundleDependencies {
  readonly allowFallback?: () => boolean
  readonly current: CurrentDataRepository
  /** 조회 장애 때 사용하는 번들 자료다. 사용한 대체 버전의 ID를 그대로 반환한다. */
  readonly fallback: {
    readonly referenceData: ReferenceDataRepository
    readonly benchmarks: BenchmarkRepository
    readonly gpuPrices: GpuPriceCatalogRepository
    readonly modelPerformance: ModelPerformanceRepository
  }
}

/**
 * 새 견적이 사용하는 현재 자료 묶음(가격 릴리스, 성능 스냅숏, GPU 가격 목록, 환율 개정, 모델 성능 스냅숏)을 정한다.
 * 발행 자료를 조회하지 못하면 번들 자료를 사용하고, 실제로 사용한 대체 버전과 사유를 함께 반환한다. 대체 자료도 읽지
 * 못하면 그 오류를 전달한다.
 */
export class ResolveCurrentDataBundle {
  constructor(private readonly dependencies: ResolveCurrentDataBundleDependencies) {}

  async execute(): Promise<CurrentDataBundleDto> {
    try {
      return currentDataBundleDto(await this.dependencies.current.getCurrent())
    } catch (error) {
      if (this.dependencies.allowFallback?.() === false) throw error
      const reason = error instanceof ApplicationError ? error.code : 'REFERENCE_DATA_UNAVAILABLE'
      const { referenceData, benchmarks, gpuPrices, modelPerformance } = this.dependencies.fallback
      const [priceReleaseId, benchmark, prices, performance] = await Promise.all([
        referenceData.getDefaultReleaseId(),
        benchmarks.getSnapshot(),
        gpuPrices.getCatalog(),
        modelPerformance.getSnapshot(),
      ])
      return currentDataBundleDto(
        {
          priceReleaseId,
          benchmarkSnapshotId: benchmark.snapshotId,
          gpuPriceCatalogId: prices.catalogId,
          modelPerformanceSnapshotId: performance.snapshotId,
        },
        reason,
      )
    }
  }
}
