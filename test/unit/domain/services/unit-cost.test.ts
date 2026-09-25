import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { calculateCostPerUser } from '@/domain/services/unit-cost'
import { calculatedCost, notApplicableCost, unknownCost } from '@/domain/value-objects/cost-value'
import { d, usd } from '../../../support/values'

describe('calculateCostPerUser', () => {
  it('총비용을 사용자 수로 나눈다', () => {
    expect(calculateCostPerUser(calculatedCost(usd('1000')), d('4')).cost).toEqual(
      calculatedCost(usd('250')),
    )
  })

  it('사용자가 0명이면 인당 비용은 적용 불가다', () => {
    expect(calculateCostPerUser(calculatedCost(usd('240000')), d('0')).cost).toEqual(
      notApplicableCost('ZERO_USERS'),
    )
  })

  it('총비용이 미산정이면 인당 비용도 미산정이며, 부분합을 인당 금액으로 표시하지 않는다', () => {
    // Act
    const result = calculateCostPerUser(
      unknownCost('MISSING_PRICE', ['outputPrice'], usd('100')),
      d('4'),
    )

    // Assert
    expect(result.cost).toEqual(unknownCost('MISSING_PRICE', ['outputPrice']))
  })

  it('총비용이 적용 불가이면 인당 비용도 같은 사유의 적용 불가다', () => {
    expect(calculateCostPerUser(notApplicableCost('NOT_SELECTED'), d('4')).cost).toEqual(
      notApplicableCost('NOT_SELECTED'),
    )
  })

  it('음수 사용자 수를 거부한다', () => {
    expect(() => calculateCostPerUser(calculatedCost(usd('1')), d('-1'))).toThrow(InvalidInputError)
  })

  it('근거에 산식 ID, 총비용, 사용자 수를 기록한다', () => {
    // Act
    const result = calculateCostPerUser(calculatedCost(usd('1000')), d('4'))

    // Assert
    expect(result.evidence.formulaId).toBe('unit.cost_per_user')
    expect(result.evidence.inputs).toEqual([
      { name: 'total', value: '1000', unit: 'USD' },
      { name: 'users', value: '4', unit: 'users' },
    ])
  })
})
