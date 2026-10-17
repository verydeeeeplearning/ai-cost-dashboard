import { describe, expect, it } from 'vitest'
import {
  commercialPlanFieldsSchema,
  revenueRowSchema,
} from '@/infrastructure/persistence/enterprise-observation-schema'
import { evaluateCommercialPlan } from '@/domain/enterprise/product-unit-economics'

const period = {
  start: '2026-10-01T00:00:00+09:00',
  end: '2026-11-01T00:00:00+09:00',
  timeZone: 'Asia/Seoul',
}
const fields = {
  period,
  unit: 'account',
  currency: 'KRW',
  demand: '100',
  price: '2000',
  priceBasis: 'user_assumption',
  qualityRate: '1',
  includedUnits: '10',
  overagePolicy: 'charge',
  unitLimit: null,
  baseFee: '100000',
  discount: '0',
  refund: '0',
  supportCost: '0',
  cost: { amount: '150000', complete: true, supportIncluded: true },
  incrementalCost: '150000',
  outcomeUnitsPerBillingUnit: null,
}
describe('계정 청구와 완료 단위의 구분', () => {
  it('환산이 없으면 저장 가능한 입력이며 결과는 미확인으로 남는다', () => {
    const plan = commercialPlanFieldsSchema.parse(fields)
    expect(evaluateCommercialPlan(plan)).toMatchObject({
      status: 'unknown',
      reasonCode: 'UNIT_MAPPING_UNKNOWN',
    })
  })
  it('계정당10개 완료의 명시적 매핑은 계정100개와 완료1000개를 구분한다', () => {
    const plan = commercialPlanFieldsSchema.parse({ ...fields, outcomeUnitsPerBillingUnit: '10' })
    expect(evaluateCommercialPlan(plan)).toMatchObject({
      status: 'calculated',
      unit: 'account',
      deliveredUnits: '100',
      effectiveCompletionUnits: '1000',
      unitCost: '1500',
      costPerEffectiveCompletion: '150',
      expectedRevenue: '280000',
      scopeMargin: '130000',
      observedRevenue: null,
    })
    expect(
      revenueRowSchema.safeParse({
        transactionKey: 'account-billing-001',
        transactionAt: '2026-10-15T10:00:00+09:00',
        servicePeriod: period,
        currency: 'KRW',
        gross: '280000',
        discount: '0',
        refund: '0',
        recognized: '280000',
        recognitionPolicy: 'service_period',
        unit: 'account',
        quantity: '100',
      }).success,
    ).toBe(true)
  })
})
