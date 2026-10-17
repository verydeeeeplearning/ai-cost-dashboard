import { PlatformError } from '@/application/platform/platform-errors'
import type { PriceRevision } from '@/domain/platform/catalog/price-revision'

/** 기존 공수 민감도 모델은 일반 입력·출력 단가만 소비합니다. 조건부 단가는 별도 과금 계산이 필요합니다. */
export function assertPlainDecisionApiPrice(price: PriceRevision): void {
  if (
    !['input_token', 'output_token'].includes(price.dimension) ||
    Object.entries(price.conditions).some(([key, value]) => key !== 'batch' || value !== false)
  )
    throw new PlatformError('VALIDATION_REQUIRED', 'CONDITIONAL_API_PRICE_REQUIRES_BILLING_MIX')
}
