import { describe, it, expect } from 'vitest'
import { evaluateCommercialPlan } from '@/domain/enterprise/product-unit-economics'
import type { CommercialPlanFields } from '@/domain/enterprise/service-commercial-plan'
const plan: CommercialPlanFields = {
  period: { start: '2026-01-01T00:00:00Z', end: '2026-02-01T00:00:00Z', timeZone: 'UTC' },
  unit: 'effective_completion',
  currency: 'KRW',
  demand: '100',
  price: null,
  priceBasis: 'user_assumption',
  qualityRate: '1',
  includedUnits: '0',
  overagePolicy: 'charge',
  unitLimit: null,
  baseFee: '0',
  discount: '0',
  refund: '0',
  supportCost: '10',
  cost: { amount: '200', complete: true, supportIncluded: true },
  incrementalCost: '100',
  priceTiers: [
    { upTo: '100', price: '5' },
    { upTo: null, price: '8' },
  ],
}
describe('상품 단위·구간·지원·품질 가정', () => {
  it('구간 경계100/101과 한도 차단을 독립 식으로 대조한다', () => {
    expect(evaluateCommercialPlan(plan)).toMatchObject({
      expectedRevenue: '500',
      scopeMargin: '300',
    })
    expect(evaluateCommercialPlan({ ...plan, demand: '101' })).toMatchObject({
      expectedRevenue: '508',
    })
    expect(
      evaluateCommercialPlan({ ...plan, demand: '101', overagePolicy: 'block', unitLimit: '100' }),
    ).toMatchObject({ expectedRevenue: '500' })
  })
  it('같은 지원비를 이중 차감하지 않고 미포함 지원비는 한 번 차감한다', () => {
    expect(evaluateCommercialPlan(plan)).toMatchObject({ scopeMargin: '300' })
    expect(
      evaluateCommercialPlan({ ...plan, cost: { ...plan.cost, supportIncluded: false } }),
    ).toMatchObject({ scopeMargin: '290' })
  })
  it('credit을 유효완료와 자동 동일시하지 않는다', () => {
    expect(evaluateCommercialPlan({ ...plan, unit: 'credit' })).toMatchObject({
      status: 'unknown',
      reasonCode: 'UNIT_MAPPING_UNKNOWN',
    })
    expect(
      evaluateCommercialPlan({ ...plan, unit: 'credit', outcomeUnitsPerBillingUnit: '0.5' }),
    ).toMatchObject({
      status: 'calculated',
      unit: 'credit',
      deliveredUnits: '100',
      effectiveCompletionUnits: '50',
      unitCost: '2',
      costPerEffectiveCompletion: '4',
    })
  })
  it('미확인 품질·미완전 원가·구간 순서·ROI 영 분모를 제한한다', () => {
    expect(evaluateCommercialPlan({ ...plan, qualityRate: null }).status).toBe('unknown')
    expect(
      evaluateCommercialPlan({ ...plan, cost: { ...plan.cost, complete: false } }).status,
    ).toBe('unknown')
    expect(() =>
      evaluateCommercialPlan({
        ...plan,
        priceTiers: [
          { upTo: null, price: '5' },
          { upTo: '100', price: '8' },
        ],
      }),
    ).toThrow()
  })
})
