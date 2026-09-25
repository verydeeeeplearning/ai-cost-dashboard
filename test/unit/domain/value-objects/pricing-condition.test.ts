import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  PRICING_CONDITIONS,
  isPricingCondition,
  parsePricingCondition,
} from '@/domain/value-objects/pricing-condition'
import { captureError } from '../../../support/capture-error'

describe('PricingCondition', () => {
  it('GPU 단가 조건으로 온디맨드, 예약 기간, 구매를 정의한다', () => {
    expect(PRICING_CONDITIONS).toEqual([
      'on_demand',
      'reserved_1_month',
      'reserved_1_year',
      'reserved_3_year',
      'purchase',
    ])
  })

  it('정의된 조건 문자열을 해석한다', () => {
    expect(parsePricingCondition('reserved_1_year')).toBe('reserved_1_year')
    expect(isPricingCondition('on_demand')).toBe(true)
  })

  it.each(['spot', 'On_Demand', ''])('알 수 없는 단가 조건을 거부한다: %j', (value) => {
    // Act
    const error = captureError(() => parsePricingCondition(value))

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe('pricingCondition')
  })
})
