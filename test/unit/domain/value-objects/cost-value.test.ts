import { describe, expect, it } from 'vitest'
import { CurrencyMismatchError, InvalidArgumentError } from '@/domain/errors/domain-error'
import * as costValueModule from '@/domain/value-objects/cost-value'
import {
  calculatedCost,
  isCalculated,
  notApplicableCost,
  rankByCost,
  sumCosts,
  unknownCost,
} from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'

const usd = (text: string) => Money.of(Decimal.parse(text), 'USD')

describe('CostValue', () => {
  describe('생성', () => {
    it('산정 값은 금액을 보관한다', () => {
      // Act
      const cost = calculatedCost(usd('4'))

      // Assert
      expect(cost.status).toBe('calculated')
      expect(isCalculated(cost)).toBe(true)
      expect(cost.value.toString()).toBe('4 USD')
    })

    it('미산정 값은 사유 코드, 누락 필드, 확인된 부분 금액을 보관한다', () => {
      // Act
      const cost = unknownCost('MISSING_PRICE', ['outputPrice'], usd('2'))

      // Assert
      expect(cost.status).toBe('unknown')
      expect(isCalculated(cost)).toBe(false)
      expect(cost.reasonCode).toBe('MISSING_PRICE')
      expect(cost.missingFields).toEqual(['outputPrice'])
      expect(cost.knownPartial?.toString()).toBe('2 USD')
    })

    it('적용 불가 값은 사유 코드를 보관한다', () => {
      // Act
      const cost = notApplicableCost('ZERO_USERS')

      // Assert
      expect(cost.status).toBe('not_applicable')
      expect(cost.reasonCode).toBe('ZERO_USERS')
    })

    it.each(['', 'missing price', 'missingPrice', '_MISSING'])(
      '대문자 스네이크 표기가 아닌 사유 코드 %j를 거부한다',
      (reasonCode) => {
        expect(() => unknownCost(reasonCode, [])).toThrow(InvalidArgumentError)
        expect(() => notApplicableCost(reasonCode)).toThrow(InvalidArgumentError)
      },
    )

    it('생성한 값과 누락 필드 목록은 변경할 수 없다', () => {
      // Arrange
      const fields = ['outputPrice']

      // Act
      const cost = unknownCost('MISSING_PRICE', fields)
      fields.push('inputPrice')

      // Assert
      expect(Object.isFrozen(cost)).toBe(true)
      expect(Object.isFrozen(cost.missingFields)).toBe(true)
      expect(cost.missingFields).toEqual(['outputPrice'])
    })
  })

  describe('sumCosts', () => {
    it('산정 값만 있으면 합계는 산정 값이다', () => {
      // Act
      const total = sumCosts([calculatedCost(usd('100')), calculatedCost(usd('20.5'))])

      // Assert
      expect(total).toEqual(calculatedCost(usd('120.5')))
    })

    it('실제 0원 산정 값은 합계에 0으로 포함하고, 결과도 산정 값이다', () => {
      expect(sumCosts([calculatedCost(usd('0'))])).toEqual(calculatedCost(usd('0')))
      expect(sumCosts([calculatedCost(usd('0')), calculatedCost(usd('5'))])).toEqual(
        calculatedCost(usd('5')),
      )
    })

    it('미산정 값을 포함한 합계는 미산정이며, 확인된 부분합을 보존한다', () => {
      // Arrange
      const values = [
        calculatedCost(usd('100')),
        unknownCost('MISSING_PRICE', ['outputPrice'], usd('30')),
        calculatedCost(usd('20')),
      ]

      // Act
      const total = sumCosts(values)

      // Assert
      expect(total.status).toBe('unknown')
      if (total.status !== 'unknown') return
      expect(total.reasonCode).toBe('MISSING_PRICE')
      expect(total.missingFields).toEqual(['outputPrice'])
      expect(total.knownPartial?.toString()).toBe('150 USD')
    })

    it('미산정 사유가 여러 개면 INCOMPLETE_COMPONENTS 사유와 누락 필드 합집합을 반환한다', () => {
      // Arrange
      const values = [
        unknownCost('MISSING_PRICE', ['outputPrice', 'inputPrice']),
        unknownCost('MISSING_THROUGHPUT', ['throughputPerGpu']),
        unknownCost('MISSING_PRICE', ['inputPrice']),
      ]

      // Act
      const total = sumCosts(values)

      // Assert
      expect(total.status).toBe('unknown')
      if (total.status !== 'unknown') return
      expect(total.reasonCode).toBe('INCOMPLETE_COMPONENTS')
      expect(total.missingFields).toEqual(['outputPrice', 'inputPrice', 'throughputPerGpu'])
    })

    it('확인된 금액이 없으면 부분합을 0으로 채우지 않는다', () => {
      // Act
      const total = sumCosts([unknownCost('MISSING_PRICE', ['outputPrice'])])

      // Assert
      expect(total.status).toBe('unknown')
      if (total.status !== 'unknown') return
      expect(total.knownPartial).toBeUndefined()
    })

    it('적용 불가 값은 합계에서 제외한다', () => {
      // Act
      const total = sumCosts([calculatedCost(usd('100')), notApplicableCost('ZERO_USERS')])

      // Assert
      expect(total).toEqual(calculatedCost(usd('100')))
    })

    it('모든 값이 적용 불가이면 합계도 적용 불가이며, 사유가 같으면 그 사유를 유지한다', () => {
      // Act
      const total = sumCosts([notApplicableCost('ZERO_USERS'), notApplicableCost('ZERO_USERS')])

      // Assert
      expect(total).toEqual(notApplicableCost('ZERO_USERS'))
    })

    it('모든 값이 적용 불가이고 사유가 다르면 ALL_COMPONENTS_NOT_APPLICABLE 사유를 사용한다', () => {
      // Act
      const total = sumCosts([notApplicableCost('ZERO_USERS'), notApplicableCost('NOT_SELECTED')])

      // Assert
      expect(total).toEqual(notApplicableCost('ALL_COMPONENTS_NOT_APPLICABLE'))
    })

    it('빈 목록의 합계는 적용 불가(NO_COMPONENTS)다', () => {
      expect(sumCosts([])).toEqual(notApplicableCost('NO_COMPONENTS'))
    })

    it('통화가 다른 산정 값을 합산하면 CurrencyMismatchError가 발생한다', () => {
      // Arrange
      const values = [calculatedCost(usd('1')), calculatedCost(Money.of(Decimal.ONE, 'KRW'))]

      // Act & Assert
      expect(() => sumCosts(values)).toThrow(CurrencyMismatchError)
    })
  })

  describe('rankByCost', () => {
    it('순위 비교에는 산정 값만 사용하고, 미산정 값과 적용 불가 값은 제외 목록으로 반환한다', () => {
      // Arrange
      const entries = [
        { key: 'A', cost: calculatedCost(usd('300')) },
        { key: 'B', cost: unknownCost('MISSING_PRICE', ['outputPrice'], usd('100')) },
        { key: 'C', cost: calculatedCost(usd('200')) },
        { key: 'D', cost: notApplicableCost('TIER_INSUFFICIENT') },
      ]

      // Act
      const ranking = rankByCost(entries)

      // Assert
      expect(ranking.ranked.map((entry) => [entry.key, entry.rank])).toEqual([
        ['C', 1],
        ['A', 2],
      ])
      expect(ranking.ranked[0]?.amount.toString()).toBe('200 USD')
      expect(ranking.excluded.map((entry) => [entry.key, entry.cost.status])).toEqual([
        ['B', 'unknown'],
        ['D', 'not_applicable'],
      ])
    })

    it('부분 금액이 가장 낮은 미산정 대안도 최저 비용 순위에 포함하지 않는다', () => {
      // Arrange
      const entries = [
        { key: 'incomplete', cost: unknownCost('MISSING_PRICE', ['outputPrice'], usd('1')) },
        { key: 'complete', cost: calculatedCost(usd('500')) },
      ]

      // Act
      const ranking = rankByCost(entries)

      // Assert
      expect(ranking.ranked[0]?.key).toBe('complete')
      expect(ranking.ranked).toHaveLength(1)
    })

    it('금액이 같으면 같은 순위를 부여하고, 다음 순위는 그 수만큼 건너뛴다', () => {
      // Arrange
      const entries = [
        { key: 'A', cost: calculatedCost(usd('300')) },
        { key: 'C', cost: calculatedCost(usd('200')) },
        { key: 'E', cost: calculatedCost(usd('200.00')) },
      ]

      // Act
      const ranking = rankByCost(entries)

      // Assert
      expect(ranking.ranked.map((entry) => [entry.key, entry.rank])).toEqual([
        ['C', 1],
        ['E', 1],
        ['A', 3],
      ])
    })
  })

  describe('공개 API', () => {
    it('미산정 값을 숫자 0으로 변환하는 공개 함수를 제공하지 않는다', () => {
      // 공개 함수를 추가하면 이 목록을 함께 검토해야 한다.
      expect(Object.keys(costValueModule).sort()).toEqual([
        'COST_AGGREGATE_REASON',
        'calculatedCost',
        'isCalculated',
        'notApplicableCost',
        'rankByCost',
        'sumCosts',
        'unknownCost',
      ])
    })
  })
})
