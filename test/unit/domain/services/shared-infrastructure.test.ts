import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { allocateSharedCost } from '@/domain/services/shared-infrastructure'
import {
  calculatedCost,
  notApplicableCost,
  sumCosts,
  unknownCost,
} from '@/domain/value-objects/cost-value'
import { d, usd } from '../../../support/values'

const weights = (...values: string[]) =>
  values.map((value, index) => ({ key: `workload-${index + 1}`, weight: d(value) }))

describe('allocateSharedCost', () => {
  it('공유 클러스터 1,000을 업무 4개가 사용해도 전체 비용은 1,000이며, 배분 합계도 1,000이다', () => {
    // Act
    const allocation = allocateSharedCost(calculatedCost(usd('1000')), weights('1', '1', '1', '1'))

    // Assert
    expect(allocation.total).toEqual(calculatedCost(usd('1000')))
    expect(allocation.allocations.map((item) => item.cost)).toEqual(
      Array(4).fill(calculatedCost(usd('250'))),
    )
    expect(sumCosts(allocation.allocations.map((item) => item.cost))).toEqual(
      calculatedCost(usd('1000')),
    )
  })

  it('토큰 비중으로 배분하고 배분 비율을 기록한다', () => {
    // Act
    const allocation = allocateSharedCost(
      calculatedCost(usd('1000')),
      weights('100', '200', '300', '400'),
    )

    // Assert
    expect(allocation.allocations.map((item) => item.share?.toString())).toEqual([
      '0.1',
      '0.2',
      '0.3',
      '0.4',
    ])
    expect(allocation.allocations.map((item) => item.cost)).toEqual([
      calculatedCost(usd('100')),
      calculatedCost(usd('200')),
      calculatedCost(usd('300')),
      calculatedCost(usd('400')),
    ])
  })

  it('나누어떨어지지 않으면 반올림 차이를 가장 큰 비중의 업무에 더해 배분 전 총액을 보존한다', () => {
    // Act
    const allocation = allocateSharedCost(calculatedCost(usd('1000')), weights('1', '1', '1'))

    // Assert
    expect(allocation.allocations.map((item) => item.cost)).toEqual([
      calculatedCost(usd('333.333333333334')),
      calculatedCost(usd('333.333333333333')),
      calculatedCost(usd('333.333333333333')),
    ])
    expect(sumCosts(allocation.allocations.map((item) => item.cost))).toEqual(
      calculatedCost(usd('1000')),
    )
  })

  it('모든 업무의 토큰이 0이면 배분을 적용하지 않고 총액만 유지한다', () => {
    // Act
    const allocation = allocateSharedCost(calculatedCost(usd('1000')), weights('0', '0'))

    // Assert
    expect(allocation.total).toEqual(calculatedCost(usd('1000')))
    expect(allocation.allocations.map((item) => [item.share, item.cost])).toEqual([
      [undefined, notApplicableCost('ZERO_ALLOCATION_WEIGHT')],
      [undefined, notApplicableCost('ZERO_ALLOCATION_WEIGHT')],
    ])
  })

  it('총액이 미산정이면 배분 결과도 같은 사유의 미산정이다', () => {
    // Act
    const allocation = allocateSharedCost(
      unknownCost('MISSING_THROUGHPUT', ['throughputPerGpu'], usd('500')),
      weights('1', '3'),
    )

    // Assert
    expect(allocation.allocations.map((item) => item.cost)).toEqual([
      unknownCost('MISSING_THROUGHPUT', ['throughputPerGpu']),
      unknownCost('MISSING_THROUGHPUT', ['throughputPerGpu']),
    ])
    expect(allocation.allocations.map((item) => item.share?.toString())).toEqual(['0.25', '0.75'])
  })

  it('총액이 적용 불가이면 배분 결과도 같은 사유의 적용 불가다', () => {
    // Act
    const allocation = allocateSharedCost(notApplicableCost('NOT_SELECTED'), weights('1'))

    // Assert
    expect(allocation.allocations[0]?.cost).toEqual(notApplicableCost('NOT_SELECTED'))
  })

  it('음수 토큰 비중을 거부한다', () => {
    expect(() => allocateSharedCost(calculatedCost(usd('1')), weights('-1'))).toThrow(
      InvalidInputError,
    )
  })

  it('근거에 배분 기준, 총액, 업무별 토큰을 기록한다', () => {
    // Act
    const allocation = allocateSharedCost(calculatedCost(usd('1000')), weights('1', '3'))

    // Assert
    expect(allocation.evidence.formulaId).toBe('shared.token_share_allocation')
    expect(allocation.evidence.assumptions).toContainEqual({
      code: 'ALLOCATION_BASIS',
      value: 'token_share',
    })
    expect(allocation.evidence.inputs.map((input) => [input.name, input.value])).toEqual([
      ['total', '1000'],
      ['tokens:workload-1', '1'],
      ['tokens:workload-2', '3'],
    ])
    expect(allocation.allocations.map((item) => item.weight.toString())).toEqual(['1', '3'])
  })

  it('사용자 수 비중으로 배분하면 근거에 업무별 사용자 수와 배분 기준을 기록한다', () => {
    // Act
    const allocation = allocateSharedCost(
      calculatedCost(usd('900')),
      weights('1000', '500'),
      'user_share',
    )

    // Assert
    expect(allocation.allocations.map((item) => item.cost)).toEqual([
      calculatedCost(usd('600')),
      calculatedCost(usd('300')),
    ])
    expect(allocation.evidence).toEqual({
      formulaId: 'shared.user_share_allocation',
      inputs: [
        { name: 'total', value: '900', unit: 'USD' },
        { name: 'users:workload-1', value: '1000', unit: 'persons' },
        { name: 'users:workload-2', value: '500', unit: 'persons' },
      ],
      assumptions: [{ code: 'ALLOCATION_BASIS', value: 'user_share' }],
    })
  })
})
