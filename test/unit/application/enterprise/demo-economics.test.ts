import { describe, expect, it } from 'vitest'
import {
  createDemoCashPlan,
  createDemoOperations,
  createDemoProduct,
} from '@/application/enterprise/demo-economics'

describe('합성 화면의 독립 경제성 범위', () => {
  it('B 직접 현금은 월300·100·100만원이며 전체 TCA는 부분합 미확인으로 유지한다', () => {
    const dto = createDemoCashPlan()
    expect(dto.schedule.map((row) => row.cash.amount)).toEqual(['3000000', '1000000', '1000000'])
    expect(dto.schedule.map((row) => row.signedCash.amount)).toEqual([
      '-3000000',
      '-1000000',
      '-1000000',
    ])
    expect(dto.directCash.amount).toBe('5000000')
    expect(dto.totalCost).toMatchObject({ status: 'unknown', knownPartial: { amount: '5000000' } })
    expect(dto.context.scopeKey).toBe('B-CASH')
  })
  it('월간 문의 사례의 상호배타 분기를 계산하고 불리한 60% 조건도 유지한다', () => {
    const dto = createDemoOperations()
    expect(dto.calls).toBe('22000')
    expect(dto.baselineHours).toBe('2666.7')
    expect(dto.alternativeHours).toBe('2580')
    expect(dto.netHours).toBe('86.7')
    const adverse = createDemoOperations({ acceptancePercent: '60' })
    expect(adverse.netDirection).toBe('increased')
    expect(adverse.netHours).toBe('80')
    expect(dto.context.scopeKey).toBe('OPS-MONTH')
  })
  it('별도 상품의 결과당 원가와 예상 수익은 같은 분모이며 PF-Q4에 합산하지 않는다', () => {
    const dto = createDemoProduct()
    expect(dto.unitCost).toMatchObject({ status: 'calculated', value: { amount: '300' } })
    expect(dto.revenue.amount).toBe('18000000')
    expect(dto.difference.amount).toBe('9000000')
    expect(dto.context.scopeKey).toBe('P-PRODUCT')
    expect(createDemoProduct({ quantity: '0' }).unitCost.status).toBe('unknown')
  })
})
