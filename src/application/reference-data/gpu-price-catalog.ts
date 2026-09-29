import type { GpuPriceEntry } from '@/domain/services/gpu-price-selection'

/** GPU 가격 목록이다. 공개 임대 가격과 참고 추정가를 하드웨어별 항목으로 보관한다. */
export interface GpuPriceCatalog {
  readonly catalogId: string
  readonly sourceNote: string
  readonly entries: readonly GpuPriceEntry[]
}
