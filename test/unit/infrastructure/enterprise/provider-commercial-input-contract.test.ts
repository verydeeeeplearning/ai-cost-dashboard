import { describe, it, expect } from 'vitest'
import { commercialPlanFieldsSchema } from '@/infrastructure/persistence/enterprise-observation-schema'

describe('공급상품 고정 입력을 사용하는 상품 원가 계약', () => {
  it('고정 공급 입력을 원가 가정에 보존하며 고객 판매 가격과 불완전 상태를 유지한다', () => {
    const fields = {
      period: {
        start: '2026-10-01T00:00:00.000Z',
        end: '2026-11-01T00:00:00.000Z',
        timeZone: 'UTC',
      },
      unit: 'effective_completion',
      currency: 'USD',
      demand: '30000',
      price: '600',
      priceBasis: 'user_assumption',
      qualityRate: '1',
      includedUnits: '0',
      overagePolicy: 'charge',
      unitLimit: null,
      baseFee: '0',
      discount: '0',
      refund: '0',
      supportCost: null,
      cost: { amount: '68.8', complete: false, supportIncluded: false },
      incrementalCost: null,
      providerInput: {
        inputId: '40000000-0000-4000-8000-000000000001',
        inputHash: 'a'.repeat(64),
        priceBasis: 'hypothesis',
      },
    }
    const parsed = commercialPlanFieldsSchema.safeParse(fields)
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      expect(parsed.data.price).toBe('600')
      expect(parsed.data.cost).toEqual(fields.cost)
      expect(parsed.data).toMatchObject({ providerInput: fields.providerInput })
    }
  })
})
