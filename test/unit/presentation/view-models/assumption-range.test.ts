import { describe, expect, it } from 'vitest'
import type { CostValueDto } from '@/application/dtos/common'
import type { AssumptionDto } from '@/application/dtos/decision-summary'
import { assumptionRangeOf } from '@/presentation/view-models/assumption-range'

const usd = (amount: string): CostValueDto => ({
  status: 'calculated',
  value: { amount, currency: 'USD' },
})
const missing: CostValueDto = {
  status: 'unknown',
  reasonCode: 'MISSING_PRICE',
  missingFields: ['price'],
}

let sequence = 0
function assumption(low: CostValueDto, base: CostValueDto, high: CostValueDto): AssumptionDto {
  sequence += 1
  return {
    assumptionId: `assumption-${sequence}`,
    label: '가정',
    note: '',
    low: { total: low, preferred: 'selection' },
    base: { total: base, preferred: 'selection' },
    high: { total: high, preferred: 'selection' },
    swing: usd('0'),
    changesDecision: false,
  }
}

describe('assumptionRangeOf', () => {
  it('모든 가정의 낮음, 기준, 높음 누적 금액 중 가장 작은 값과 가장 큰 값을 필요 예산의 가정 범위로 반환한다', () => {
    // Arrange
    const assumptions = [
      assumption(usd('890000'), usd('1744731.74'), usd('2100000')),
      assumption(usd('1500000'), usd('1744731.74'), usd('8370000')),
    ]

    // Act
    const range = assumptionRangeOf(assumptions)

    // Assert
    expect(range).toEqual({
      low: { amount: '890000', currency: 'USD' },
      high: { amount: '8370000', currency: 'USD' },
    })
  })

  it('산정하지 못한 금액은 범위 계산에서 제외한다', () => {
    // Arrange
    const assumptions = [assumption(missing, usd('100'), usd('300'))]

    // Act
    const range = assumptionRangeOf(assumptions)

    // Assert
    expect(range).toEqual({
      low: { amount: '100', currency: 'USD' },
      high: { amount: '300', currency: 'USD' },
    })
  })

  it('가정이 없거나 산정한 금액이 없으면 범위를 반환하지 않는다', () => {
    expect(assumptionRangeOf([])).toBeUndefined()
    expect(assumptionRangeOf([assumption(missing, missing, missing)])).toBeUndefined()
  })

  it('통화가 섞이면 범위를 반환하지 않는다', () => {
    // Arrange
    const krw: CostValueDto = { status: 'calculated', value: { amount: '1000', currency: 'KRW' } }

    // Act
    const range = assumptionRangeOf([assumption(usd('1'), usd('2'), krw)])

    // Assert
    expect(range).toBeUndefined()
  })
})
