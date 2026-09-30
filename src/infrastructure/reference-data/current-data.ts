import { ApplicationError } from '@/application/errors'
import type {
  CompanionDataIds,
  CompanionDataRepository,
  CurrentDataIds,
  CurrentDataRepository,
} from '@/application/ports/current-data-repository'
import type { GpuPriceCatalogRepository } from '@/application/ports/gpu-price-catalog-repository'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import {
  LATEST_BENCHMARK_SNAPSHOT_ID,
  LATEST_MODEL_PERFORMANCE_SNAPSHOT_ID,
} from './bundled-benchmarks'
import { CURRENT_CATALOG_PATH, type JsonFetcher } from './http-reference-data'

/**
 * 번들에 포함한 성능·GPU 가격·모델 성능 자료의 현재 ID다. 스냅숏 원문은 크므로 ID 상수를 사용하고, GPU 가격 목록은
 * 작은 파일이므로 목록의 ID를 읽는다.
 */
export class BundledCompanionData implements CompanionDataRepository {
  constructor(private readonly gpuPrices: GpuPriceCatalogRepository) {}

  async getCompanions(): Promise<CompanionDataIds> {
    return {
      benchmarkSnapshotId: LATEST_BENCHMARK_SNAPSHOT_ID,
      gpuPriceCatalogId: (await this.gpuPrices.getCatalog()).catalogId,
      modelPerformanceSnapshotId: LATEST_MODEL_PERFORMANCE_SNAPSHOT_ID,
    }
  }
}

/** 번들 방식 배포의 현재 자료 묶음이다. 가격 릴리스는 번들 기본 버전이다. */
export class BundledCurrentData implements CurrentDataRepository {
  constructor(
    private readonly referenceData: ReferenceDataRepository,
    private readonly companions: CompanionDataRepository,
  ) {}

  async getCurrent(): Promise<CurrentDataIds> {
    const [priceReleaseId, companions] = await Promise.all([
      this.referenceData.getDefaultReleaseId(),
      this.companions.getCompanions(),
    ])
    return { priceReleaseId, ...companions }
  }
}

const ID_FIELDS = [
  'priceReleaseId',
  'benchmarkSnapshotId',
  'gpuPriceCatalogId',
  'modelPerformanceSnapshotId',
] as const

/** A2의 현재 자료 묶음을 읽는다. 응답이 없거나 형식이 다르면 REFERENCE_DATA_UNAVAILABLE로 거부한다. */
export class HttpCurrentDataRepository implements CurrentDataRepository {
  constructor(private readonly fetchJson: JsonFetcher) {}

  async getCurrent(): Promise<CurrentDataIds> {
    const response = await this.fetchJson(CURRENT_CATALOG_PATH)
    const data = (response.body as { data?: Record<string, unknown> } | null)?.data
    if (response.status !== 200 || data === undefined || data === null)
      throw new ApplicationError('REFERENCE_DATA_UNAVAILABLE', '현재 자료를 불러오지 못했다.')
    const ids = Object.fromEntries(ID_FIELDS.map((field) => [field, data[field]]))
    if (ID_FIELDS.some((field) => typeof ids[field] !== 'string' || ids[field] === ''))
      throw new ApplicationError('REFERENCE_DATA_UNAVAILABLE', '현재 자료의 형식이 다르다.')
    return ids as unknown as CurrentDataIds
  }
}
