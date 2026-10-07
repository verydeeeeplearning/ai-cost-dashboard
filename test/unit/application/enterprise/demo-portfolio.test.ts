import { describe, expect, it } from 'vitest'
import { createDemoPortfolioScreen } from '@/application/enterprise/demo-portfolio'

describe('전사 투자 화면의 합성 계산 자료', () => {
  it('현재 B·C·S와 비교 A·C·S의 원천을 계산하고 공유 기반을 한 번만 집계한다', () => {
    const dto = createDemoPortfolioScreen()
    expect(dto.current.cash).toEqual({ amount: '11000000', currency: 'KRW' })
    expect(dto.current.humanHours).toBe('150')
    expect(dto.comparison.cash).toEqual({ amount: '10000000', currency: 'KRW' })
    expect(dto.comparison.humanHours).toBe('130')
    expect(dto.current.budgetStatus).toBe('violated')
    expect(dto.current.qualityStatus).toBe('unknown')
    expect(dto.current.approvalStatus).toBe('not_granted')
    expect(dto.current.budgetDifference).toEqual({ amount: '1000000', currency: 'KRW' })
    expect(dto.current.budgetUsagePercent).toBe('110')
    expect(dto.current.humanUsagePercent).toBe('94')
    expect(dto.current.sharedSourceCount).toBe(1)
    expect(dto.current.sourceEconomicEventIds).toHaveLength(3)
    expect(dto.rows.map((row) => row.cash.amount)).toEqual([
      '4000000',
      '5000000',
      '3000000',
      '3000000',
    ])
    expect(dto.rows.map((row) => row.humanHours)).toEqual(['60', '80', '30', '40'])
  })

  it('선택 변경은 재계산하며 빠진 공유 기반을 자동 승인하거나 선택하지 않는다', () => {
    const dto = createDemoPortfolioScreen(['B', 'C'])
    expect(dto.current.cash.amount).toBe('11000000')
    expect(dto.current.missingDependencyCodes).toEqual(['S'])
    expect(dto.rows.find((row) => row.code === 'S')?.selected).toBe(false)
    expect(dto.current.approvalStatus).toBe('not_granted')
    expect(dto.actions.save.available).toBe(false)
    expect(dto.actions.freeze.available).toBe(false)
  })

  it('JSON 경계에 Money·Decimal 원량 객체와 조직 API 요청을 포함하지 않는다', () => {
    const dto = createDemoPortfolioScreen([])
    expect(dto.current.cash.amount).toBe('0')
    expect(dto.current.humanHours).toBe('0')
    expect(JSON.parse(JSON.stringify(dto))).toEqual(dto)
    expect(dto.dataMode).toBe('demo')
    expect(dto.actions.freeze.reason).toBe('서버 저장·승인 기능이 연결되지 않았습니다.')
  })
})
