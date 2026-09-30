import { ApplicationError } from '@/application/errors'
import type { CurrentDataRepository } from '@/application/ports/current-data-repository'
import type { GpuPriceCatalogRepository } from '@/application/ports/gpu-price-catalog-repository'
import type { GpuPriceCatalog } from '@/application/reference-data/gpu-price-catalog'
import { createBundledGpuPriceRepository, LATEST_GPU_PRICE_CATALOG_ID } from './bundled-benchmarks'
import type { JsonFetcher } from './http-reference-data'
import { JsonGpuPriceCatalogRepository } from './json-gpu-price-catalog-repository'

/** 릴리스 GPU 가격 목록 JSON의 경로(K5)다. */
export function gpuPriceCatalogPath(catalogId: string): string {
  return `/api/gpu-prices/${encodeURIComponent(catalogId)}`
}

/**
 * 공개 기준정보를 HTTP로 읽는 배포(catalogMode http)의 GPU 가격 목록 저장소다(2D 7-3). 현재 자료 묶음(A2)의 GPU
 * 가격 목록이 번들 목록이면 번들 JSON을 사용하고, 릴리스 목록이면 K5로 한 번만 내려받는다. 현재 자료나 릴리스 목록을
 * 읽지 못하면 번들 목록을 사용하므로, 가격 서버에 장애가 있어도 하드웨어 비교 화면은 번들 가격으로 동작한다.
 */
export class HttpGpuPriceCatalogRepository implements GpuPriceCatalogRepository {
  private readonly releases = new Map<string, JsonGpuPriceCatalogRepository>()

  constructor(
    private readonly fetchJson: JsonFetcher,
    private readonly current: CurrentDataRepository,
    private readonly bundled: GpuPriceCatalogRepository = createBundledGpuPriceRepository(),
  ) {}

  async getCatalog(): Promise<GpuPriceCatalog> {
    let catalogId: string
    try {
      catalogId = (await this.current.getCurrent()).gpuPriceCatalogId
    } catch {
      return this.bundled.getCatalog()
    }
    if (catalogId === LATEST_GPU_PRICE_CATALOG_ID) return this.bundled.getCatalog()
    let repository = this.releases.get(catalogId)
    if (repository === undefined) {
      repository = new JsonGpuPriceCatalogRepository(() => this.load(catalogId))
      this.releases.set(catalogId, repository)
    }
    try {
      return await repository.getCatalog()
    } catch {
      return this.bundled.getCatalog()
    }
  }

  private async load(catalogId: string): Promise<unknown> {
    const response = await this.fetchJson(gpuPriceCatalogPath(catalogId))
    if (response.status !== 200)
      throw new ApplicationError(
        'REFERENCE_DATA_UNAVAILABLE',
        `GPU 가격 목록을 불러오지 못했다: ${catalogId}`,
      )
    return response.body
  }
}
