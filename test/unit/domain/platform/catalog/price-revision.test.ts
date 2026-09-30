import { describe, expect, it } from 'vitest'
import {
  pricePerQuantity,
  priceRevisionOf,
  type PriceRevision,
} from '@/domain/platform/catalog/price-revision'
import { priceRevisionInput } from '../../../../support/price-revision'

describe('가격 개정과 원문 단위', () => {
  it.each([
    ['1', '0.00000200', '2'],
    ['1000', '0.002', '2'],
    ['1000000', '2.00', '2'],
    ['1', '0', '0'],
  ])('%s개당 %s 단가를 백만 개당 %s 단가로 정확하게 변환한다', (unit, rate, expected) => {
    const price = priceRevisionOf(priceRevisionInput({ unitQuantity: unit, rate }))
    expect(pricePerQuantity(price, '1000000').toString()).toBe(expected)
    expect(price.unitQuantity).toBe(unit)
    expect(price.rate).toBe(rate)
  })

  it('근거가 있는 0 단가를 유지하며, 근거 없는 0을 무료 가격으로 수용하지 않는다', () => {
    expect(priceRevisionOf(priceRevisionInput({ rate: '0' })).rate).toBe('0')
    expect(() => priceRevisionOf(priceRevisionInput({ rate: '0', evidenceIds: [] }))).toThrow(
      expect.objectContaining({ code: 'VALIDATION_FAILED' }),
    )
  })

  it.each(['', '-1', '1e-6', '0.0000000000001', '1'.repeat(41)])(
    '잘못된 단가 %s 값을 반올림하거나 0으로 수용하지 않는다',
    (rate) => {
      expect(() => priceRevisionOf(priceRevisionInput({ rate }))).toThrow()
    },
  )

  it.each(['', '0', '-1', '0.5', '1e6', '1'.repeat(41), null])(
    '단위 수량 %s 값은 확인된 양의 정수여야 한다',
    (unitQuantity) => {
      expect(() =>
        priceRevisionOf(priceRevisionInput({ unitQuantity } as Partial<PriceRevision>)),
      ).toThrow()
    },
  )

  it('소수 12자리로 정확하게 표현할 수 없는 단위 환산은 검토를 요구한다', () => {
    const price = priceRevisionOf(priceRevisionInput({ unitQuantity: '3', rate: '1' }))
    expect(() => pricePerQuantity(price, '1')).toThrow(
      expect.objectContaining({ code: 'VALIDATION_FAILED' }),
    )
    expect(() => pricePerQuantity(price, '0')).toThrow()
  })

  it('조직 계약의 범위와 KRW 원문·환산 환율 참조를 보존한다', () => {
    const price = priceRevisionOf(
      priceRevisionInput({
        scope: { kind: 'organization', organizationId: 'organization-a' },
        rate: '3000',
        currency: 'KRW',
        conversionFxRevisionId: 'fx-one',
      }),
    )
    expect(price).toMatchObject({
      scope: { kind: 'organization', organizationId: 'organization-a' },
      rate: '3000',
      currency: 'KRW',
      conversionFxRevisionId: 'fx-one',
    })
  })

  it.each([
    { currency: 'usd' },
    { scope: { kind: 'organization', organizationId: '' } },
    { scope: { kind: 'public', organizationId: 'organization-a' } },
    { scope: { kind: 'unknown' } },
    { dimension: 'unknown' },
    { channel: '' },
    { modelId: '' },
    { region: '' },
    { contentHash: 'not-a-hash' },
    { evidenceIds: [''] },
    { evidenceIds: ['evidence-one', 'evidence-one'] },
  ])('확인되지 않은 가격 정체성과 근거를 거부한다: %j', (overrides) => {
    expect(() => priceRevisionOf(priceRevisionInput(overrides as Partial<PriceRevision>))).toThrow()
  })

  it('적용일 미확인은 관측일로 대체하지 않는다', () => {
    const price = priceRevisionOf(
      priceRevisionInput({ effectiveFrom: null, effectiveDateStatus: 'unknown' }),
    )
    expect(price.effectiveFrom).toBeNull()
    expect(price.effectiveDateStatus).toBe('unknown')
  })

  it.each([
    { effectiveFrom: null },
    { effectiveFrom: '2026-02-30' },
    { effectiveFrom: '2026-9-28' },
    { effectiveUntil: '2026-09-28' },
    { effectiveUntil: '2026-09-27' },
    { effectiveUntil: 'invalid' },
    { effectiveDateStatus: 'unknown' },
  ])('모순되거나 유효하지 않은 적용 기간을 거부한다: %j', (overrides) => {
    expect(() => priceRevisionOf(priceRevisionInput(overrides as Partial<PriceRevision>))).toThrow()
  })

  it('구성 가격·약정·캐시·컨텍스트·UTC 조건을 원문과 함께 불변으로 보관한다', () => {
    const input = priceRevisionInput({
      modelId: null,
      dimension: 'gpu_hour',
      conditions: {
        commitmentMonths: 12,
        upfrontAmount: '1200.00',
        billingPeriod: 'hour',
        gpusPerUnit: 8,
        contextTokens: { from: 0, until: 200000 },
        cacheTtlSeconds: 300,
        batch: false,
        utcWindows: [{ weekdays: [1, 2], startMinute: 1320, endMinute: 120, priority: 1 }],
        combinableDiscounts: ['cache', 'commitment'],
      },
    })
    const price = priceRevisionOf(input)
    expect(price.conditions).toEqual(input.conditions)
    expect(Object.isFrozen(price)).toBe(true)
    expect(Object.isFrozen(price.scope)).toBe(true)
    expect(Object.isFrozen(price.evidenceIds)).toBe(true)
    expect(Object.isFrozen(price.conditions.contextTokens)).toBe(true)
    expect(Object.isFrozen(price.conditions.utcWindows?.[0]?.weekdays)).toBe(true)
    expect(Object.isFrozen(input.conditions)).toBe(false)
    expect(price.conditions).not.toBe(input.conditions)
  })

  it.each([
    { unrecognized: true },
    { contextTokens: { from: 20, until: 20 } },
    { contextTokens: { from: -1, until: null } },
    { contextTokens: { from: 0, until: null, unrecognized: true } },
    { gpusPerUnit: 0 },
    { minimumSeats: 0 },
    { commitmentMonths: 0.5 },
    { upfrontAmount: '-1' },
    { cacheTtlSeconds: 0 },
    { batch: 'yes' },
    { billingPeriod: 'week' },
    { utcWindows: [{ weekdays: [7], startMinute: 0, endMinute: 60, priority: 1 }] },
    { utcWindows: [{ weekdays: [1, 1], startMinute: 0, endMinute: 60, priority: 1 }] },
    { utcWindows: [{ weekdays: [1], startMinute: 1440, endMinute: 60, priority: 1 }] },
    { utcWindows: [{ weekdays: [1], startMinute: 0, endMinute: 60, priority: -1 }] },
    { combinableDiscounts: ['unknown'] },
  ])('알려지지 않거나 잘못된 과금 조건을 정상 단가로 수용하지 않는다: %j', (conditions) => {
    expect(() =>
      priceRevisionOf(priceRevisionInput({ conditions } as Partial<PriceRevision>)),
    ).toThrow()
  })

  it('공급업체 시장 차원은 선택 항목이며, 값이 있으면 확인한 형식으로 보관하고 틀린 값은 거부한다', () => {
    // Arrange
    const market = {
      vendorChannel: 'csp_managed',
      serviceTier: 'priority',
      priceKind: 'list',
    } as const

    // Act
    const withMarket = priceRevisionOf(priceRevisionInput({ market }))
    const legacy = priceRevisionOf(priceRevisionInput())

    // Assert
    expect(withMarket.market).toEqual(market)
    expect(Object.isFrozen(withMarket.market)).toBe(true)
    expect(legacy).not.toHaveProperty('market')
    expect(() =>
      priceRevisionOf(priceRevisionInput({ market: { serviceTier: 'gold' } as never })),
    ).toThrow()
  })
})
