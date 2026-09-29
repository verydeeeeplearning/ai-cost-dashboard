import type { PriceResolution } from '@/domain/platform/catalog/resolve-price'
import type { Decimal } from './decimal'
import type { PricingCondition } from './pricing-condition'

export type GpuBillingUnit = 'gpu_hour' | 'gpu_month'

/**
 * GPU 가격의 출처다. org_quote는 조직 견적, public_list는 공개 임대가, reference_estimate는 SemiAnalysis 참고
 * 추정가다. 참고 추정가는 사용자가 명시적으로 선택한 경우에만 입력한다(H4).
 */
export const GPU_PRICE_SOURCES = Object.freeze([
  'org_quote',
  'public_list',
  'reference_estimate',
] as const)
export type GpuPriceSource = (typeof GPU_PRICE_SOURCES)[number]

/**
 * GPU 1개와 구성 단위 1개의 가격을 구분한다. 단가가 없으면 미산정이며,
 * 가격 개정 선택의 실패 사유와 원문은 priceResolution에 유지한다.
 */
interface GpuPrice {
  readonly pricePerGpu?: Decimal
  readonly pricePerUnit?: Decimal
  readonly sourceRef?: string
  readonly priceResolution?: PriceResolution
}

export interface GpuRental extends GpuPrice {
  readonly kind: 'rental'
  readonly pricingCondition: Exclude<PricingCondition, 'purchase'>
  readonly billingUnit: GpuBillingUnit
  /** 실제 약정 개월이다. 없으면 구형 임대 계산을 유지한다. */
  readonly commitmentMonths?: Decimal
  /** 구성 단위 1개의 약정 전체 선납액이다. 미확인은 0으로 처리하지 않는다. */
  readonly upfrontPerUnit?: Decimal
  /** 월 과금 시간이다. 가동률을 곱하지 않는다. */
  readonly billedHoursPerMonth?: Decimal
  readonly billedHoursSourceRef?: string
  /** 기준정보 밖에서 입력한 가격의 출처다. 하드웨어 비교에서 추가한 대안에만 있고, 임대 비용 근거에 기록한다. */
  readonly priceSource?: GpuPriceSource
}

export interface GpuPurchase extends GpuPrice {
  readonly kind: 'purchase'
}
