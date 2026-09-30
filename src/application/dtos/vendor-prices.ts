import type { PriceFreshness } from '@/domain/services/price-freshness'
import type { PriceKind, ServiceTier, VendorChannel } from '@/domain/value-objects/vendor-price-key'

/**
 * 비교 행의 표시 구분이다. list·contract는 공급업체의 목록가·계약가이고, aggregator는 집계기가 표시한 기준 가격,
 * openrouter는 OpenRouter를 거쳐 판매하는 가격이다.
 */
export type VendorPriceLabel = 'list' | 'contract' | 'aggregator' | 'openrouter'

export interface VendorPriceRowDto {
  readonly key: string
  readonly provider: string
  readonly vendorChannel: VendorChannel
  readonly quantization: string | null
  readonly serviceTier: ServiceTier
  readonly priceKind: PriceKind
  readonly region: string | null
  readonly inputPerMillion: string | null
  readonly outputPerMillion: string | null
  /** 입력 3 : 출력 1로 섞은 100만 토큰당 단가다. 입력이나 출력 단가가 없으면 null이다. */
  readonly blendedPerMillion: string | null
  readonly checkedOn: string | null
  readonly freshness: PriceFreshness | null
  readonly label: VendorPriceLabel
  readonly isLowest: boolean
  readonly isCurrent: boolean
  readonly revisionIds: readonly string[]
  /**
   * 이 행의 가격으로 계산할 수 있는 API 대안과 그 대안의 가격 개정이다(2D 7-5). 행의 개정이 대안의 발행 가격 선택에
   * 있을 때만 포함하며, 없으면 계산에 선택할 수 없다.
   */
  readonly selectableOptions?: readonly VendorPriceOptionDto[]
}

/** 공급업체 가격으로 계산할 대안과 가격 개정이다. 시나리오 입력의 공급업체 가격 선택과 같은 형식이다. */
export interface VendorPriceOptionDto {
  readonly optionId: string
  readonly priceRevisionId: string
}

export interface VendorPriceComparisonDto {
  readonly modelId: string
  readonly rows: readonly VendorPriceRowDto[]
  readonly lowestKey: string | null
  readonly currentKey: string | null
}
