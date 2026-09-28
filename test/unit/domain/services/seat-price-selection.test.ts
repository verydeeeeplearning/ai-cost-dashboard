import { describe, expect, it } from 'vitest'
import { createSeatOption } from '@/domain/entities/deployment-option'
import { priceSelectionOf } from '@/domain/platform/catalog/resolve-price'
import { calculateSeatCost } from '@/domain/services/seat-cost'
import { seatOptionProps } from '../../../support/builders'
import { priceRevisionInput } from '../../../support/price-revision'
import { d, usd } from '../../../support/values'
import { calculatedCost } from '@/domain/value-objects/cost-value'

describe('좌석 가격 개정과 계약 누락 정책', () => {
  const id = seatOptionProps().id
  function option(
    policy: 'contract_required' | 'contract_then_public',
    conditions = {},
    billing: 'monthly' | 'annual' = 'monthly',
  ) {
    return createSeatOption({
      ...seatOptionProps(),
      subscription: { billing, pricePerSeatPerMonth: d('999') },
      priceSelection: priceSelectionOf({
        query: {
          scope: { kind: 'organization', organizationId: 'org-a' },
          contractPolicy: policy,
          modelId: 'model-test',
          optionId: id,
          provider: 'provider-test',
          channel: 'subscription',
          region: null,
          valuationDate: '2026-09-28',
        },
        revisions: [
          priceRevisionInput({
            optionId: id,
            modelId: 'model-test',
            provider: 'provider-test',
            channel: 'subscription',
            dimension: 'seat_month',
            unitQuantity: '10',
            rate: '200',
            conditions,
          }),
        ],
      }),
    })
  }
  it('확인한 연 결제 조건을 적용하며 단위는 좌석당 월 단가로 유지한다', () => {
    const result = calculateSeatCost(
      option('contract_then_public', { billingPeriod: 'year', commitmentMonths: 12 }, 'annual'),
      [{ key: 'w', users: d('2') }],
      d('10'),
      d('12'),
    )
    expect(result.calculation.cost).toEqual(calculatedCost(usd('480')))
  })
  it('연 결제 조건이 없는 가격으로 약정 비용을 추정하지 않는다', () => {
    const result = calculateSeatCost(
      option('contract_then_public', {}, 'annual'),
      [{ key: 'w', users: d('2') }],
      d('10'),
      d('12'),
    )
    expect(result.calculation.cost).toMatchObject({
      status: 'unknown',
      reasonCode: 'PRICE_CONDITION_UNSUPPORTED',
    })
  })
  it('가격이 미확인이어도 사용자가 없으면 구독 비용은 0이다', () => {
    const result = calculateSeatCost(
      option('contract_required'),
      [{ key: 'w', users: d('0') }],
      d('10'),
      d('3'),
    )
    expect(result.calculation.cost).toEqual(calculatedCost(usd('0')))
  })
  it('required에서 계약이 없으면 정적 단가와 공개 가격으로 대체하지 않는다', () => {
    const result = calculateSeatCost(
      option('contract_required'),
      [{ key: 'w', users: d('2') }],
      d('10'),
      d('3'),
    )
    expect(result.calculation.cost).toMatchObject({
      status: 'unknown',
      reasonCode: 'PRICE_MISSING',
    })
  })
  it('명시적인 공개 대체 정책은 원문 단위당 좌석 가격과 근거를 적용한다', () => {
    const result = calculateSeatCost(
      option('contract_then_public'),
      [{ key: 'w', users: d('2') }],
      d('10'),
      d('3'),
    )
    expect(result.calculation.cost).toEqual(calculatedCost(usd('120')))
    expect(result.calculation.evidence.inputs).toContainEqual(
      expect.objectContaining({ name: 'publicFallback' }),
    )
    expect(result.calculation.evidence.inputs).toContainEqual(
      expect.objectContaining({ name: 'nativeUnitQuantity', unit: 'seat-months' }),
    )
  })
  it('가격 개정의 최소 좌석 수를 적용한다', () => {
    const result = calculateSeatCost(
      option('contract_then_public', { minimumSeats: 5 }),
      [{ key: 'w', users: d('2') }],
      d('10'),
      d('3'),
    )
    expect(result.seats).toEqual(d('5'))
    expect(result.calculation.cost).toEqual(calculatedCost(usd('300')))
  })
  it('지원하지 않는 선납 조건은 기존 가격을 사용하지 않고 사유를 유지한다', () => {
    const result = calculateSeatCost(
      option('contract_then_public', { upfrontAmount: '100', commitmentMonths: 1 }),
      [{ key: 'w', users: d('2') }],
      d('10'),
      d('3'),
    )
    expect(result.calculation.cost).toMatchObject({
      status: 'unknown',
      reasonCode: 'PRICE_CONDITION_UNSUPPORTED',
    })
  })
})
