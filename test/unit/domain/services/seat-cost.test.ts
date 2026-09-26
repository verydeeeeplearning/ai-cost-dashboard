import { describe, expect, it } from 'vitest'
import {
  createSeatOption,
  seatBillingOf,
  type RentalPricingCondition,
  type SeatBilling,
} from '@/domain/entities/deployment-option'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { calculateSeatCost } from '@/domain/services/seat-cost'
import { calculatedCost, unknownCost } from '@/domain/value-objects/cost-value'
import { seatOptionProps } from '../../../support/builders'
import { captureError } from '../../../support/capture-error'
import { d, usd } from '../../../support/values'

// 기본 대안: 좌석당 월 $25(월 결제), 최소 5석
const standard = createSeatOption(seatOptionProps())

const usages = (...users: string[]) =>
  users.map((value, index) => ({ key: `workload-${index + 1}`, users: d(value) }))

describe('calculateSeatCost', () => {
  it('좌석 비용은 좌석 수 × 좌석당 월 단가 × 개월 수이고, 좌석 수는 사용자 수 합계다', () => {
    // Act
    const result = calculateSeatCost(standard, usages('1000', '500'), d('20000'), d('12'))

    // Assert
    expect(result.seats).toEqual(d('1500'))
    expect(result.calculation.cost).toEqual(calculatedCost(usd('450000')))
  })

  it('사용자 수 합계가 정수가 아니면 올림한다', () => {
    // Act
    const result = calculateSeatCost(standard, usages('1650.4', '0.3'), d('20000'), d('1'))

    // Assert
    expect(result.seats).toEqual(d('1651'))
    expect(result.calculation.cost).toEqual(calculatedCost(usd('41275')))
  })

  it('같은 직원이 여러 업무를 사용할 수 있으므로 좌석 수는 기간 직원 수를 넘지 않는다', () => {
    // Act
    const result = calculateSeatCost(standard, usages('15000', '9000'), d('20000'), d('12'))

    // Assert
    expect(result.seats).toEqual(d('20000'))
    expect(result.calculation.cost).toEqual(calculatedCost(usd('6000000')))
  })

  it('사용자가 있으면 최소 좌석 수 이상을 구독한다', () => {
    // Act
    const result = calculateSeatCost(standard, usages('2'), d('20000'), d('12'))

    // Assert
    expect(result.seats).toEqual(d('5'))
    expect(result.calculation.cost).toEqual(calculatedCost(usd('1500')))
  })

  it('최소 좌석 수가 없으면 사용자 수만큼 구독한다', () => {
    // Arrange
    const option = createSeatOption(
      seatOptionProps({ subscription: { billing: 'monthly', pricePerSeatPerMonth: d('30') } }),
    )

    // Act
    const result = calculateSeatCost(option, usages('2'), d('20000'), d('12'))

    // Assert
    expect(result.seats).toEqual(d('2'))
    expect(result.calculation.cost).toEqual(calculatedCost(usd('720')))
  })

  it('사용자가 없으면 최소 좌석 수를 적용하지 않고, 좌석 수와 비용은 0이다', () => {
    // Act
    const result = calculateSeatCost(standard, usages('0', '0'), d('20000'), d('12'))

    // Assert
    expect(result.seats).toEqual(d('0'))
    expect(result.calculation.cost).toEqual(calculatedCost(usd('0')))
  })

  it('결제 방식의 좌석 단가가 없으면 미산정이다. 다만 사용자가 없으면 단가와 관계없이 0이다', () => {
    // Arrange
    const unpriced = createSeatOption(seatOptionProps({ subscription: { billing: 'annual' } }))

    // Act
    const used = calculateSeatCost(unpriced, usages('10'), d('20000'), d('12'))
    const unused = calculateSeatCost(unpriced, usages('0'), d('20000'), d('12'))

    // Assert
    expect(used.seats).toEqual(d('10'))
    expect(used.calculation.cost).toEqual(unknownCost('MISSING_PRICE', ['pricePerSeat']))
    expect(unused.calculation.cost).toEqual(calculatedCost(usd('0')))
  })

  it('근거에 사용자 수, 직원 수, 최소 좌석 수, 좌석 수, 좌석 단가, 개월 수, 결제 방식을 기록한다', () => {
    // Arrange
    const sourceRef = 'AI Models Competitive Research!N7'
    const option = createSeatOption(
      seatOptionProps({
        subscription: {
          billing: 'annual',
          pricePerSeatPerMonth: d('20'),
          minimumSeats: d('5'),
          sourceRef,
        },
      }),
    )

    // Act
    const result = calculateSeatCost(option, usages('600', '400'), d('20000'), d('12'))

    // Assert
    expect(result.calculation.cost).toEqual(calculatedCost(usd('240000')))
    expect(result.calculation.evidence).toEqual({
      formulaId: 'seat.subscription_cost',
      inputs: [
        { name: 'users', value: '1000', unit: 'persons' },
        { name: 'employees', value: '20000', unit: 'persons' },
        { name: 'minimumSeats', value: '5', unit: 'seats', sourceRef },
        { name: 'seats', value: '1000', unit: 'seats' },
        { name: 'pricePerSeat', value: '20', unit: 'USD/seat-month', sourceRef },
        { name: 'months', value: '12', unit: 'months' },
      ],
      assumptions: [{ code: 'SEAT_BILLING', value: 'annual' }],
    })
  })

  it('최소 좌석 수와 좌석 단가가 없으면 근거의 값을 비워 둔다', () => {
    // Arrange
    const option = createSeatOption(seatOptionProps({ subscription: { billing: 'monthly' } }))

    // Act
    const result = calculateSeatCost(option, usages('3'), d('20000'), d('12'))

    // Assert
    expect(
      result.calculation.evidence.inputs
        .filter(({ name }) => name === 'minimumSeats' || name === 'pricePerSeat')
        .map(({ name, value }) => [name, value]),
    ).toEqual([
      ['minimumSeats', null],
      ['pricePerSeat', null],
    ])
  })

  it.each<[string, () => unknown]>([
    ['users', () => calculateSeatCost(standard, usages('-1'), d('20000'), d('12'))],
    ['employees', () => calculateSeatCost(standard, usages('1'), d('-1'), d('12'))],
    ['months', () => calculateSeatCost(standard, usages('1'), d('20000'), d('0'))],
  ])('%s 값이 범위를 벗어나면 거부한다', (field, action) => {
    // Act
    const error = captureError(action)

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe(field)
  })
})

describe('seatBillingOf', () => {
  it.each<[RentalPricingCondition, SeatBilling]>([
    ['on_demand', 'monthly'],
    ['reserved_1_month', 'monthly'],
    ['reserved_1_year', 'annual'],
    ['reserved_3_year', 'annual'],
  ])('단가 조건 %s에는 %s 결제 단가를 사용한다', (condition, billing) => {
    expect(seatBillingOf(condition)).toBe(billing)
  })
})
