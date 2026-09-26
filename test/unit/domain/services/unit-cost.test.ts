import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  calculateCostPerRequest,
  calculateCostPerUser,
  calculateMonthlyCostPerUser,
} from '@/domain/services/unit-cost'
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

describe('calculateMonthlyCostPerUser', () => {
  it('기간이 하나이면 기간 비용을 사용자 수와 개월 수로 나눈다', () => {
    // Act
    const result = calculateMonthlyCostPerUser(calculatedCost(usd('120000')), [
      { users: d('100'), months: d('12') },
    ])

    // Assert
    expect(result.cost).toEqual(calculatedCost(usd('100')))
  })

  it('기간이 여러 개이면 비용을 사용자·월의 합계로 나눈다', () => {
    // Act
    const result = calculateMonthlyCostPerUser(calculatedCost(usd('240000')), [
      { users: d('100'), months: d('12') },
      { users: d('300'), months: d('12') },
    ])

    // Assert
    expect(result.cost).toEqual(calculatedCost(usd('50')))
  })

  it('사용자·월이 0이면 적용 불가다', () => {
    expect(
      calculateMonthlyCostPerUser(calculatedCost(usd('100')), [{ users: d('0'), months: d('12') }])
        .cost,
    ).toEqual(notApplicableCost('ZERO_USERS'))
  })

  it('비용이 미산정이면 미산정이며, 부분합을 단위 비용으로 표시하지 않는다', () => {
    expect(
      calculateMonthlyCostPerUser(unknownCost('MISSING_PRICE', ['outputPrice'], usd('100')), [
        { users: d('10'), months: d('12') },
      ]).cost,
    ).toEqual(unknownCost('MISSING_PRICE', ['outputPrice']))
  })

  it('비용이 적용 불가이면 같은 사유의 적용 불가다', () => {
    expect(
      calculateMonthlyCostPerUser(notApplicableCost('NOT_SELECTED'), [
        { users: d('10'), months: d('12') },
      ]).cost,
    ).toEqual(notApplicableCost('NOT_SELECTED'))
  })

  it('음수 사용자 수와 0 이하의 개월 수를 거부한다', () => {
    const total = calculatedCost(usd('1'))
    expect(() => calculateMonthlyCostPerUser(total, [{ users: d('-1'), months: d('12') }])).toThrow(
      InvalidInputError,
    )
    expect(() => calculateMonthlyCostPerUser(total, [{ users: d('1'), months: d('0') }])).toThrow(
      InvalidInputError,
    )
  })

  it('근거에 산식 ID, 비용, 사용자·월을 기록한다', () => {
    // Act
    const result = calculateMonthlyCostPerUser(calculatedCost(usd('120000')), [
      { users: d('100'), months: d('12') },
    ])

    // Assert
    expect(result.evidence.formulaId).toBe('unit.monthly_cost_per_user')
    expect(result.evidence.inputs).toEqual([
      { name: 'total', value: '120000', unit: 'USD' },
      { name: 'userMonths', value: '1200', unit: 'user-months' },
    ])
  })
})

describe('calculateCostPerRequest', () => {
  it('비용을 요청 수로 나눈다', () => {
    expect(calculateCostPerRequest(calculatedCost(usd('1000')), d('20000')).cost).toEqual(
      calculatedCost(usd('0.05')),
    )
  })

  it('요청이 0건이면 적용 불가다', () => {
    expect(calculateCostPerRequest(calculatedCost(usd('1000')), d('0')).cost).toEqual(
      notApplicableCost('ZERO_REQUESTS'),
    )
  })

  it('비용이 미산정이면 미산정이다', () => {
    expect(
      calculateCostPerRequest(unknownCost('MISSING_PRICE', ['inputPrice'], usd('5')), d('10')).cost,
    ).toEqual(unknownCost('MISSING_PRICE', ['inputPrice']))
  })

  it('음수 요청 수를 거부한다', () => {
    expect(() => calculateCostPerRequest(calculatedCost(usd('1')), d('-1'))).toThrow(
      InvalidInputError,
    )
  })

  it('근거에 산식 ID, 비용, 요청 수를 기록한다', () => {
    // Act
    const result = calculateCostPerRequest(calculatedCost(usd('1000')), d('20000'))

    // Assert
    expect(result.evidence.formulaId).toBe('unit.cost_per_request')
    expect(result.evidence.inputs).toEqual([
      { name: 'total', value: '1000', unit: 'USD' },
      { name: 'requests', value: '20000', unit: 'requests' },
    ])
  })
})
