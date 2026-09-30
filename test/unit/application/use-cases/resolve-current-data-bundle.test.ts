import { describe, expect, it } from 'vitest'
import { ApplicationError } from '@/application/errors'
import type { BenchmarkRepository } from '@/application/ports/benchmark-repository'
import type {
  CurrentDataIds,
  CurrentDataRepository,
} from '@/application/ports/current-data-repository'
import type { GpuPriceCatalogRepository } from '@/application/ports/gpu-price-catalog-repository'
import type { ModelPerformanceRepository } from '@/application/ports/model-performance-repository'
import type { BenchmarkSnapshot } from '@/application/reference-data/benchmark-snapshot'
import type { GpuPriceCatalog } from '@/application/reference-data/gpu-price-catalog'
import type { ModelPerformanceSnapshot } from '@/application/reference-data/model-performance-snapshot'
import { ResolveCurrentDataBundle } from '@/application/use-cases/resolve-current-data-bundle'
import { FakeReferenceDataRepository, syntheticRelease } from '../../../support/application'

const PUBLISHED: CurrentDataIds = {
  priceReleaseId: 'pub-20261001-000000000001',
  benchmarkSnapshotId: 'inferencex-2026-10-01',
  gpuPriceCatalogId: 'gpu-prices-2026-10',
  modelPerformanceSnapshotId: 'model-performance-2026-10-01',
}

/** 번들에 포함한 대체 자료다. 조회 장애 때만 사용한다. */
function fallback() {
  const benchmarks: BenchmarkRepository = {
    getSnapshot: async () => ({ snapshotId: 'inferencex-bundled' }) as BenchmarkSnapshot,
    getSummary: async () => {
      throw new Error('사용하지 않는다.')
    },
  }
  const gpuPrices: GpuPriceCatalogRepository = {
    getCatalog: async () => ({ catalogId: 'gpu-prices-bundled' }) as GpuPriceCatalog,
  }
  const modelPerformance: ModelPerformanceRepository = {
    getSnapshot: async () =>
      ({ snapshotId: 'model-performance-bundled' }) as ModelPerformanceSnapshot,
  }
  return {
    referenceData: new FakeReferenceDataRepository(syntheticRelease()),
    benchmarks,
    gpuPrices,
    modelPerformance,
  }
}

function current(read: () => Promise<CurrentDataIds>): CurrentDataRepository {
  return { getCurrent: read }
}

describe('ResolveCurrentDataBundle(2D 6-1)', () => {
  it('발행한 현재 자료의 가격 릴리스, 성능 스냅숏, GPU 가격 목록, 환율 개정, 모델 성능 스냅숏 ID를 반환한다', async () => {
    // Arrange
    const resolve = new ResolveCurrentDataBundle({
      current: current(async () => PUBLISHED),
      fallback: fallback(),
    })

    // Act
    const result = await resolve.execute()

    // Assert
    expect(result).toEqual({
      ...PUBLISHED,
      exchangeRateRevisionId: `release:${PUBLISHED.priceReleaseId}`,
      source: 'published',
      fallbackReason: null,
    })
  })

  it('현재 자료를 조회하지 못하면, 실제로 사용한 번들 대체 버전과 사유를 표시한다', async () => {
    // Arrange
    const resolve = new ResolveCurrentDataBundle({
      current: current(async () => {
        throw new ApplicationError('REFERENCE_DATA_UNAVAILABLE', 'DB 장애')
      }),
      fallback: fallback(),
    })

    // Act
    const result = await resolve.execute()

    // Assert
    expect(result).toEqual({
      priceReleaseId: 'synthetic-release',
      benchmarkSnapshotId: 'inferencex-bundled',
      gpuPriceCatalogId: 'gpu-prices-bundled',
      modelPerformanceSnapshotId: 'model-performance-bundled',
      exchangeRateRevisionId: 'release:synthetic-release',
      source: 'fallback',
      fallbackReason: 'REFERENCE_DATA_UNAVAILABLE',
    })
  })

  it('애플리케이션 오류가 아닌 조회 실패도 대체 버전을 사용하고, 사유는 조회 불가로 기록한다', async () => {
    // Arrange
    const resolve = new ResolveCurrentDataBundle({
      current: current(async () => {
        throw new TypeError('Failed to fetch')
      }),
      fallback: fallback(),
    })

    // Act
    const result = await resolve.execute()

    // Assert
    expect(result).toMatchObject({
      source: 'fallback',
      fallbackReason: 'REFERENCE_DATA_UNAVAILABLE',
    })
  })

  it('대체 자료도 읽지 못하면, 대체 자료의 오류를 그대로 전달한다', async () => {
    // Arrange
    const broken = fallback()
    const resolve = new ResolveCurrentDataBundle({
      current: current(async () => {
        throw new ApplicationError('REFERENCE_DATA_UNAVAILABLE', 'DB 장애')
      }),
      fallback: {
        ...broken,
        gpuPrices: {
          getCatalog: async () => {
            throw new ApplicationError('REFERENCE_DATA_INVALID', '형식 오류')
          },
        },
      },
    })

    // Act and Assert
    await expect(resolve.execute()).rejects.toMatchObject({ code: 'REFERENCE_DATA_INVALID' })
  })
})
