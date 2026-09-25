import { describe, expect, it } from 'vitest'
import { accumulateTco } from '@/domain/services/tco'
import { calculatedCost, notApplicableCost, unknownCost } from '@/domain/value-objects/cost-value'
import { usd } from '../../../support/values'

describe('accumulateTco', () => {
  it('연간 지출 100, 150, 200의 누적 TCO는 100, 250, 450이며, 연간과 누적을 별도 필드로 반환한다', () => {
    // Act
    const tco = accumulateTco([
      { periodId: 'Y1', cost: calculatedCost(usd('100')) },
      { periodId: 'Y2', cost: calculatedCost(usd('150')) },
      { periodId: 'Y3', cost: calculatedCost(usd('200')) },
    ])

    // Assert
    expect(tco.map((period) => period.periodId)).toEqual(['Y1', 'Y2', 'Y3'])
    expect(tco.map((period) => period.annual)).toEqual([
      calculatedCost(usd('100')),
      calculatedCost(usd('150')),
      calculatedCost(usd('200')),
    ])
    expect(tco.map((period) => period.cumulative)).toEqual([
      calculatedCost(usd('100')),
      calculatedCost(usd('250')),
      calculatedCost(usd('450')),
    ])
  })

  it('한 해라도 미산정이면 그 해 이후 누적 TCO는 미산정이며, 확인된 부분합을 보존한다', () => {
    // Act
    const tco = accumulateTco([
      { periodId: 'Y1', cost: calculatedCost(usd('100')) },
      { periodId: 'Y2', cost: unknownCost('MISSING_PRICE', ['outputPrice'], usd('50')) },
      { periodId: 'Y3', cost: calculatedCost(usd('200')) },
    ])

    // Assert
    expect(tco[0]?.cumulative).toEqual(calculatedCost(usd('100')))
    expect(tco[1]?.cumulative.status).toBe('unknown')
    expect(tco[2]?.cumulative.status).toBe('unknown')
    if (tco[2]?.cumulative.status !== 'unknown') return
    expect(tco[2].cumulative.knownPartial?.toString()).toBe('350 USD')
    expect(tco[2].annual).toEqual(calculatedCost(usd('200')))
  })

  it('적용 불가 기간은 누적 합계에서 제외한다', () => {
    // Act
    const tco = accumulateTco([
      { periodId: 'Y1', cost: notApplicableCost('NOT_SELECTED') },
      { periodId: 'Y2', cost: calculatedCost(usd('150')) },
    ])

    // Assert
    expect(tco[0]?.cumulative).toEqual(notApplicableCost('NOT_SELECTED'))
    expect(tco[1]?.cumulative).toEqual(calculatedCost(usd('150')))
  })

  it('누적 근거에 산식 ID와 해당 기간까지의 연간 지출을 기록한다', () => {
    // Act
    const tco = accumulateTco([
      { periodId: 'Y1', cost: calculatedCost(usd('100')) },
      { periodId: 'Y2', cost: unknownCost('MISSING_PRICE', ['outputPrice']) },
    ])

    // Assert
    expect(tco[1]?.evidence.formulaId).toBe('tco.cumulative')
    expect(tco[1]?.evidence.inputs).toEqual([
      { name: 'annual:Y1', value: '100', unit: 'USD' },
      { name: 'annual:Y2', value: null },
    ])
  })

  it('빈 기간 목록은 빈 결과를 반환한다', () => {
    expect(accumulateTco([])).toEqual([])
  })
})
