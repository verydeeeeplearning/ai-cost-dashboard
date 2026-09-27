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

  describe('대안을 선택한 업무가 여럿이고 배분 기준 값의 합계가 0인 경우', () => {
    it('토큰 비중 배분은 총액을 업무 수로 똑같이 나누고, 근거에 균등 배분 규칙을 기록한다', () => {
      // Act
      const allocation = allocateSharedCost(calculatedCost(usd('1000')), weights('0', '0'))

      // Assert
      expect(allocation.total).toEqual(calculatedCost(usd('1000')))
      expect(allocation.allocations.map((item) => [item.share, item.cost])).toEqual([
        [undefined, calculatedCost(usd('500'))],
        [undefined, calculatedCost(usd('500'))],
      ])
      expect(allocation.evidence).toEqual({
        formulaId: 'shared.equal_workload_allocation',
        inputs: [
          { name: 'total', value: '1000', unit: 'USD' },
          { name: 'tokens:workload-1', value: '0', unit: 'tokens' },
          { name: 'tokens:workload-2', value: '0', unit: 'tokens' },
        ],
        assumptions: [{ code: 'ALLOCATION_BASIS', value: 'equal_workloads' }],
      })
    })

    it('나누어떨어지지 않으면 반올림 차이를 첫 업무에 더해 배분 전 총액을 보존한다', () => {
      // Act
      const allocation = allocateSharedCost(calculatedCost(usd('1000')), weights('0', '0', '0'))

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

    it('사용자 수 비중 배분은 총액을 업무 수로 똑같이 나누고, 근거에 사용자가 없는 업무의 균등 배분 규칙을 기록한다', () => {
      // Act
      const allocation = allocateSharedCost(
        calculatedCost(usd('1200')),
        weights('0', '0'),
        'user_share',
      )

      // Assert
      expect(allocation.allocations.map((item) => item.cost)).toEqual([
        calculatedCost(usd('600')),
        calculatedCost(usd('600')),
      ])
      expect(allocation.evidence.formulaId).toBe('shared.equal_workload_seat_allocation')
      expect(allocation.evidence.assumptions).toEqual([
        { code: 'ALLOCATION_BASIS', value: 'equal_workloads_without_users' },
      ])
    })

    it('총액이 미산정이면 업무마다 같은 사유의 미산정이고, 근거에 균등 배분 규칙을 기록한다', () => {
      // Act
      const allocation = allocateSharedCost(
        unknownCost('MISSING_THROUGHPUT', ['throughputPerGpu'], usd('500')),
        weights('0', '0'),
      )

      // Assert
      expect(allocation.allocations.map((item) => item.cost)).toEqual([
        unknownCost('MISSING_THROUGHPUT', ['throughputPerGpu']),
        unknownCost('MISSING_THROUGHPUT', ['throughputPerGpu']),
      ])
      expect(allocation.evidence.formulaId).toBe('shared.equal_workload_allocation')
    })

    it('총액이 적용 불가이면 배분할 비용이 없으므로 규칙을 적용하지 않는다', () => {
      // Act
      const allocation = allocateSharedCost(notApplicableCost('NOT_SELECTED'), weights('0', '0'))

      // Assert
      expect(allocation.allocations.map((item) => item.cost)).toEqual([
        notApplicableCost('ZERO_ALLOCATION_WEIGHT'),
        notApplicableCost('ZERO_ALLOCATION_WEIGHT'),
      ])
      expect(allocation.evidence.formulaId).toBe('shared.token_share_allocation')
      expect(allocation.evidence.assumptions).toEqual([
        { code: 'ALLOCATION_BASIS', value: 'token_share' },
      ])
    })
  })

  describe('대안을 선택한 업무가 하나이고 배분 기준 값이 0인 경우', () => {
    it('토큰 비중 배분은 총액 전체를 그 업무에 배분하고, 근거에 토큰이 없는 업무의 규칙을 기록한다', () => {
      // Act
      const allocation = allocateSharedCost(calculatedCost(usd('1000')), weights('0'))

      // Assert
      expect(allocation.allocations.map((item) => [item.share, item.cost])).toEqual([
        [undefined, calculatedCost(usd('1000'))],
      ])
      expect(allocation.evidence).toEqual({
        formulaId: 'shared.sole_workload_allocation',
        inputs: [
          { name: 'total', value: '1000', unit: 'USD' },
          { name: 'tokens:workload-1', value: '0', unit: 'tokens' },
        ],
        assumptions: [{ code: 'ALLOCATION_BASIS', value: 'sole_workload' }],
      })
    })

    it('사용자 수 비중 배분은 총액 전체를 그 업무에 배분하고, 근거에 사용자가 없는 업무의 규칙을 기록한다', () => {
      // Act
      const allocation = allocateSharedCost(calculatedCost(usd('1200')), weights('0'), 'user_share')

      // Assert
      expect(allocation.allocations.map((item) => item.cost)).toEqual([calculatedCost(usd('1200'))])
      expect(allocation.evidence.formulaId).toBe('shared.sole_workload_seat_allocation')
      expect(allocation.evidence.assumptions).toEqual([
        { code: 'ALLOCATION_BASIS', value: 'sole_workload_without_users' },
      ])
    })

    it('총액이 미산정이면 산정한 부분 금액을 포함한 총액을 그대로 배분한다', () => {
      // Arrange
      const total = unknownCost('MISSING_THROUGHPUT', ['throughputPerGpu'], usd('500'))

      // Act
      const allocation = allocateSharedCost(total, weights('0'))

      // Assert
      expect(allocation.allocations.map((item) => item.cost)).toEqual([total])
      expect(allocation.evidence.formulaId).toBe('shared.sole_workload_allocation')
    })

    it('총액이 적용 불가이면 배분할 비용이 없으므로 규칙을 적용하지 않는다', () => {
      // Act
      const allocation = allocateSharedCost(notApplicableCost('NOT_SELECTED'), weights('0'))

      // Assert
      expect(allocation.allocations.map((item) => item.cost)).toEqual([
        notApplicableCost('ZERO_ALLOCATION_WEIGHT'),
      ])
      expect(allocation.evidence.formulaId).toBe('shared.token_share_allocation')
      expect(allocation.evidence.assumptions).toEqual([
        { code: 'ALLOCATION_BASIS', value: 'token_share' },
      ])
    })
  })

  describe('배분 기준 값이 0인 업무와 0보다 큰 업무가 함께 대안을 선택한 경우', () => {
    it('토큰 비중 배분은 토큰이 없는 업무에 $0을 배분하고, 근거에 토큰 비중 배분 규칙을 기록한다', () => {
      // Act
      const allocation = allocateSharedCost(calculatedCost(usd('1000')), weights('0', '3'))

      // Assert
      expect(allocation.allocations.map((item) => [item.share?.toString(), item.cost])).toEqual([
        ['0', calculatedCost(usd('0'))],
        ['1', calculatedCost(usd('1000'))],
      ])
      expect(allocation.evidence.formulaId).toBe('shared.token_share_allocation')
      expect(allocation.evidence.assumptions).toEqual([
        { code: 'ALLOCATION_BASIS', value: 'token_share' },
      ])
    })

    it.each([
      ['토큰 비중', 'token_share', 'shared.token_share_allocation', 'tokens', 'tokens'],
      ['사용자 수 비중', 'user_share', 'shared.user_share_allocation', 'users', 'persons'],
    ] as const)(
      '%s 배분은 배분 기준 값이 0인 업무가 2개여도 비중으로 배분하고, 근거에 0인 업무의 배분 기준 값도 기록한다',
      (_label, basis, formulaId, name, unit) => {
        // Act
        const allocation = allocateSharedCost(
          calculatedCost(usd('900')),
          weights('0', '0', '3'),
          basis,
        )

        // Assert
        expect(allocation.allocations.map((item) => [item.share?.toString(), item.cost])).toEqual([
          ['0', calculatedCost(usd('0'))],
          ['0', calculatedCost(usd('0'))],
          ['1', calculatedCost(usd('900'))],
        ])
        expect(allocation.evidence).toEqual({
          formulaId,
          inputs: [
            { name: 'total', value: '900', unit: 'USD' },
            { name: `${name}:workload-1`, value: '0', unit },
            { name: `${name}:workload-2`, value: '0', unit },
            { name: `${name}:workload-3`, value: '3', unit },
          ],
          assumptions: [{ code: 'ALLOCATION_BASIS', value: basis }],
        })
      },
    )

    it.each([
      [
        '토큰 비중',
        'token_share',
        'shared.token_share_allocation',
        'MISSING_THROUGHPUT',
        'throughputPerGpu',
      ],
      [
        '사용자 수 비중',
        'user_share',
        'shared.user_share_allocation',
        'MISSING_PRICE',
        'pricePerSeat',
      ],
    ] as const)(
      '총액이 미산정이면, %s 배분에서 배분 기준 값이 0인 업무도 같은 사유의 미산정이고, 산정한 부분 금액은 나누지 않는다',
      (_label, basis, formulaId, reasonCode, missingField) => {
        // Act
        const allocation = allocateSharedCost(
          unknownCost(reasonCode, [missingField], usd('500')),
          weights('0', '3'),
          basis,
        )

        // Assert
        expect(allocation.allocations.map((item) => [item.share?.toString(), item.cost])).toEqual([
          ['0', unknownCost(reasonCode, [missingField])],
          ['1', unknownCost(reasonCode, [missingField])],
        ])
        expect(allocation.evidence.formulaId).toBe(formulaId)
      },
    )

    it('사용자 수 비중 배분은 사용자가 없는 업무에 $0을 배분하고, 근거에 사용자 수 비중 배분 규칙을 기록한다', () => {
      // Act
      const allocation = allocateSharedCost(
        calculatedCost(usd('1200')),
        weights('0', '3'),
        'user_share',
      )

      // Assert
      expect(allocation.allocations.map((item) => [item.share?.toString(), item.cost])).toEqual([
        ['0', calculatedCost(usd('0'))],
        ['1', calculatedCost(usd('1200'))],
      ])
      expect(allocation.evidence.formulaId).toBe('shared.user_share_allocation')
      expect(allocation.evidence.assumptions).toEqual([
        { code: 'ALLOCATION_BASIS', value: 'user_share' },
      ])
    })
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
