import { InvalidInputError } from '@/domain/errors/domain-error'

/** GPU 단가 조건이다. 같은 조건의 단가끼리만 직접 비교할 수 있다. */
export const PRICING_CONDITIONS = Object.freeze([
  'on_demand',
  'reserved_1_month',
  'reserved_1_year',
  'reserved_3_year',
  'purchase',
] as const)

export type PricingCondition = (typeof PRICING_CONDITIONS)[number]

export function isPricingCondition(value: string): value is PricingCondition {
  return (PRICING_CONDITIONS as readonly string[]).includes(value)
}

export function parsePricingCondition(value: string): PricingCondition {
  if (!isPricingCondition(value)) {
    throw new InvalidInputError('pricingCondition', `정의되지 않은 GPU 단가 조건이다: '${value}'`)
  }
  return value
}
