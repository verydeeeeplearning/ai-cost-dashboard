import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { calculateRecurringCost } from '@/domain/services/recurring-cost'
import { calculatedCost, unknownCost } from '@/domain/value-objects/cost-value'
import { d, usd } from '../../../support/values'

describe('calculateRecurringCost', () => {
  it('GPU 수 기준 비용은 GPU 수 × 월 금액 × 개월 수이며, 근거에 GPU 수를 기록한다', () => {
    // Act
    const result = calculateRecurringCost(
      { component: 'facility', basis: 'per_gpu_month', amount: d('100') },
      d('12'),
      'USD',
      { status: 'calculated', count: d('4') },
    )

    // Assert
    expect(result.cost).toEqual(calculatedCost(usd('4800')))
    expect(result.evidence.inputs).toContainEqual({ name: 'activeGpus', value: '4', unit: 'GPUs' })
    expect(result.evidence.assumptions).toEqual([{ code: 'COST_BASIS', value: 'per_gpu_month' }])
  })

  it('GPU 수를 확정하지 못하면 같은 사유로 미산정이다', () => {
    // Act
    const result = calculateRecurringCost(
      { component: 'facility', basis: 'per_gpu_month', amount: d('100') },
      d('12'),
      'USD',
      { status: 'unknown', reasonCode: 'MISSING_THROUGHPUT', missingFields: ['throughputPerGpu'] },
    )

    // Assert
    expect(result.cost).toEqual(unknownCost('MISSING_THROUGHPUT', ['throughputPerGpu']))
    expect(result.evidence.inputs).toContainEqual({ name: 'activeGpus', value: null, unit: 'GPUs' })
  })

  it('GPU 수 없이 GPU 수 기준 비용을 계산하면 오류다', () => {
    expect(() =>
      calculateRecurringCost(
        { component: 'facility', basis: 'per_gpu_month', amount: d('100') },
        d('12'),
        'USD',
      ),
    ).toThrow(InvalidInputError)
  })

  it('연 단위 비용은 월 12개월 기준을 가정으로 기록한다', () => {
    // Act
    const result = calculateRecurringCost(
      {
        component: 'personnel',
        basis: 'per_year',
        amount: d('240000'),
        sourceRef: 'Infra TCO!V72',
      },
      d('6'),
      'USD',
    )

    // Assert
    expect(result.cost).toEqual(calculatedCost(usd('120000')))
    expect(result.evidence.inputs[0]).toEqual({
      name: 'amount',
      value: '240000',
      unit: 'USD/year',
      sourceRef: 'Infra TCO!V72',
    })
    expect(result.evidence.assumptions).toContainEqual({ code: 'MONTHS_PER_YEAR', value: '12' })
  })
})
