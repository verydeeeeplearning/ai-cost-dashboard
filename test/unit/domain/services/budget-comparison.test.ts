import { describe, expect, it } from 'vitest'
import { CurrencyMismatchError } from '@/domain/errors/domain-error'
import { compareWithBudget } from '@/domain/services/budget-comparison'
import { calculatedCost, notApplicableCost, unknownCost } from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import { d, usd } from '../../../support/values'

describe('compareWithBudget', () => {
  it('전망에서 예산을 뺀 차이와 예산 대비 비율을 계산한다', () => {
    // Act
    const result = compareWithBudget(calculatedCost(usd('1200')), usd('1000'))

    // Assert
    expect(result.variance).toEqual(calculatedCost(usd('200')))
    expect(result.varianceRate).toEqual({ status: 'calculated', value: d('0.2') })
  })

  it('전망이 예산보다 작으면 차이와 비율은 음수다', () => {
    // Act
    const result = compareWithBudget(calculatedCost(usd('800')), usd('1000'))

    // Assert
    expect(result.variance).toEqual(calculatedCost(usd('-200')))
    expect(result.varianceRate).toEqual({ status: 'calculated', value: d('-0.2') })
  })

  it('예산이 0이면 차이는 계산하고 비율은 적용 불가다', () => {
    // Act
    const result = compareWithBudget(calculatedCost(usd('1200')), usd('0'))

    // Assert
    expect(result.variance).toEqual(calculatedCost(usd('1200')))
    expect(result.varianceRate).toEqual({ status: 'not_applicable', reasonCode: 'ZERO_BUDGET' })
  })

  it('전망이 미산정이면 차이와 비율도 미산정이며, 부분합으로 차이를 계산하지 않는다', () => {
    // Act
    const result = compareWithBudget(
      unknownCost('MISSING_PRICE', ['outputPrice'], usd('100')),
      usd('1000'),
    )

    // Assert
    expect(result.variance).toEqual(unknownCost('MISSING_PRICE', ['outputPrice']))
    expect(result.varianceRate).toEqual({ status: 'unknown', reasonCode: 'MISSING_PRICE' })
  })

  it('전망이 적용 불가이면 차이와 비율도 같은 사유의 적용 불가다', () => {
    // Act
    const result = compareWithBudget(notApplicableCost('NO_COMPONENTS'), usd('1000'))

    // Assert
    expect(result.variance).toEqual(notApplicableCost('NO_COMPONENTS'))
    expect(result.varianceRate).toEqual({ status: 'not_applicable', reasonCode: 'NO_COMPONENTS' })
  })

  it('전망과 예산의 통화가 다르면 거부한다', () => {
    // Arrange
    const krw = Money.of(d('1000000'), 'KRW')

    // Act
    const calculated = () => compareWithBudget(calculatedCost(usd('1200')), krw)
    const partial = () =>
      compareWithBudget(unknownCost('MISSING_PRICE', ['outputPrice'], usd('100')), krw)

    // Assert
    expect(calculated).toThrow(CurrencyMismatchError)
    expect(partial).toThrow(CurrencyMismatchError)
  })

  it('근거에 산식 ID, 전망, 예산을 기록한다', () => {
    // Act
    const result = compareWithBudget(calculatedCost(usd('1200')), usd('1000'))

    // Assert
    expect(result.evidence.formulaId).toBe('budget.variance')
    expect(result.evidence.inputs).toEqual([
      { name: 'forecast', value: '1200', unit: 'USD' },
      { name: 'budget', value: '1000', unit: 'USD' },
    ])
  })
})
