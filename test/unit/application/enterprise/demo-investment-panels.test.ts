import { describe, it, expect } from 'vitest'
import { createDemoInvestmentPanels } from '@/application/enterprise/demo-investment-panels'
describe('별도 합성 투자 패널의 도메인 연결', () => {
  it('선납·구매·임대·NPV와 60/30/미배분10을 고정 독립 oracle로 대사한다', () => {
    const dto = createDemoInvestmentPanels()
    expect(dto.prepayment).toEqual({
      monthly: '2000000',
      unused: '18000000',
      futurePayments: '0',
      refundable: '0',
    })
    expect(dto.capital).toEqual({
      purchaseCost: '8000000',
      purchaseCash: '16800000',
      leaseCost: '9600000',
    })
    expect(dto.discount).toEqual({
      npv: '413223.140495867769',
      cashTotal: '2000000',
      paybackAt: '2028-01-01T00:00:00.000Z',
    })
    expect(dto.allocation).toEqual({
      total: '3000000',
      first: '1800000',
      second: '900000',
      unallocated: '300000',
    })
  })
})
