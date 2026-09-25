import { describe, expect, it } from 'vitest'
import { CurrencyMismatchError } from '@/domain/errors/domain-error'
import { compareWithBaseline } from '@/domain/services/baseline-comparison'
import { calculatedCost, notApplicableCost, unknownCost } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { usd } from '../../../support/values'

describe('compareWithBaseline', () => {
  it('기준안 대비 절대 차이와 증감률을 계산한다', () => {
    // Act
    const comparison = compareWithBaseline(calculatedCost(usd('800')), calculatedCost(usd('1000')))

    // Assert
    expect(comparison.difference).toEqual(calculatedCost(usd('-200')))
    expect(comparison.changeRate.status).toBe('calculated')
    if (comparison.changeRate.status !== 'calculated') return
    expect(comparison.changeRate.value.toString()).toBe('-0.2')
  })

  it('기준안이 0이면 증감률은 적용 불가이고 절대 차이만 제공한다', () => {
    // Act
    const comparison = compareWithBaseline(calculatedCost(usd('500')), calculatedCost(usd('0')))

    // Assert
    expect(comparison.difference).toEqual(calculatedCost(usd('500')))
    expect(comparison.changeRate).toEqual({ status: 'not_applicable', reasonCode: 'ZERO_BASELINE' })
  })

  it('비교 대상이 미산정이면 차이와 증감률도 미산정이다', () => {
    // Act
    const comparison = compareWithBaseline(
      unknownCost('MISSING_PRICE', ['outputPrice'], usd('100')),
      calculatedCost(usd('1000')),
    )

    // Assert
    expect(comparison.difference).toEqual(unknownCost('MISSING_PRICE', ['outputPrice']))
    expect(comparison.changeRate).toEqual({ status: 'unknown', reasonCode: 'MISSING_PRICE' })
  })

  it('기준안이 미산정이어도 차이와 증감률은 미산정이다', () => {
    // Act
    const comparison = compareWithBaseline(
      calculatedCost(usd('1000')),
      unknownCost('MISSING_THROUGHPUT', ['throughputPerGpu']),
    )

    // Assert
    expect(comparison.difference).toEqual(unknownCost('MISSING_THROUGHPUT', ['throughputPerGpu']))
    expect(comparison.changeRate).toEqual({ status: 'unknown', reasonCode: 'MISSING_THROUGHPUT' })
  })

  it('비교 대상과 기준안이 서로 다른 사유로 미산정이면 사유와 누락 필드를 합친다', () => {
    // Act
    const comparison = compareWithBaseline(
      unknownCost('MISSING_PRICE', ['outputPrice']),
      unknownCost('MISSING_THROUGHPUT', ['throughputPerGpu']),
    )

    // Assert
    expect(comparison.difference).toEqual(
      unknownCost('INCOMPLETE_COMPONENTS', ['outputPrice', 'throughputPerGpu']),
    )
    expect(comparison.changeRate).toEqual({
      status: 'unknown',
      reasonCode: 'INCOMPLETE_COMPONENTS',
    })
  })

  it('기준안이 적용 불가이면 비교도 적용 불가다', () => {
    // Act
    const comparison = compareWithBaseline(
      calculatedCost(usd('1000')),
      notApplicableCost('NOT_SELECTED'),
    )

    // Assert
    expect(comparison.difference).toEqual(notApplicableCost('NOT_SELECTED'))
    expect(comparison.changeRate).toEqual({ status: 'not_applicable', reasonCode: 'NOT_SELECTED' })
  })

  it('비교 대상이 적용 불가이면 비교도 적용 불가다', () => {
    // Act
    const comparison = compareWithBaseline(
      notApplicableCost('ZERO_USERS'),
      unknownCost('MISSING_PRICE', []),
    )

    // Assert
    expect(comparison.difference).toEqual(notApplicableCost('ZERO_USERS'))
  })

  it('통화가 다르면 CurrencyMismatchError가 발생한다', () => {
    expect(() =>
      compareWithBaseline(calculatedCost(usd('1')), calculatedCost(Money.of(Decimal.ONE, 'KRW'))),
    ).toThrow(CurrencyMismatchError)
  })
})
