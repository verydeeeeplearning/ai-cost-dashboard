import type { GpuPriceCatalog } from '@/application/reference-data/gpu-price-catalog'

/** GPU 가격 목록을 조회한다. */
export interface GpuPriceCatalogRepository {
  /** 형식이 잘못되었으면, REFERENCE_DATA_INVALID, 파일을 불러오지 못하면, REFERENCE_DATA_UNAVAILABLE 오류로 거부한다. */
  getCatalog(): Promise<GpuPriceCatalog>
}
