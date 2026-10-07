import { describe, expect, it } from 'vitest'
import { jointRateBounds, assumedOutcomeCost } from '@/domain/goodput/joint-rate'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { calculatedCost, unknownCost } from '@/domain/value-objects/cost-value'

const population = {
  populationId: 'tickets-q4',
  definitionRevisionId: '00000000-0000-4000-8000-000000000001',
  count: '1000',
  unit: 'request' as const,
  period: { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' },
}
describe('공동 통과율의 수학적 경계', () => {
  it('같은 모집단의 주변 비율은 0.85~0.9이며 0.855를 기본값으로 만들지 않는다', () => {
    const result = jointRateBounds({ population, rate: '0.9' }, { population, rate: '0.95' })
    expect(result).toMatchObject({ status: 'bounded', interpretation: 'mathematical_bounds' })
    if (result.status === 'bounded')
      expect([result.low.toString(), result.high.toString()]).toEqual(['0.85', '0.9'])
  })
  it('다른 모집단·기간·정의·건수의 비율에는 경계를 생성하지 않는다', () => {
    for (const change of [
      { populationId: 'other' },
      { count: '999' },
      { definitionRevisionId: '00000000-0000-4000-8000-000000000002' },
      { period: { ...population.period, end: '2026-12-01T00:00:00Z' } },
    ])
      expect(
        jointRateBounds(
          { population, rate: '0.9' },
          { population: { ...population, ...change }, rate: '0.95' },
        ).status,
      ).toBe('unknown')
  })
  it('누락·0 모집단·허용되지 않은 비율을 구분한다', () => {
    expect(jointRateBounds({ population, rate: null }, { population, rate: '0.95' })).toMatchObject(
      { status: 'unknown', reasonCode: 'RATE_UNCONFIRMED' },
    )
    expect(
      jointRateBounds(
        { population: { ...population, count: '0' }, rate: '0.9' },
        { population: { ...population, count: '0' }, rate: '0.95' },
      ),
    ).toMatchObject({ status: 'unknown', reasonCode: 'EMPTY_POPULATION' })
    expect(() =>
      jointRateBounds({ population, rate: '1.01' }, { population, rate: '0.95' }),
    ).toThrow()
  })
  it('가정한 공동 통과율의 결과 8,000건과 단가 1,250원을 재현한다', () => {
    const result = assumedOutcomeCost(
      calculatedCost(Money.of(Decimal.parse('10000000'), 'KRW')),
      '10000',
      '0.8',
    )
    expect(result.quantity?.toString()).toBe('8000')
    expect(result.cost.status).toBe('calculated')
    if (result.cost.status === 'calculated')
      expect(result.cost.value.amount.toString()).toBe('1250')
    expect(result.confidence).toBe('assumed')
  })
  it('0·미입수·부분 TCA를 완전 결과 단가로 만들지 않는다', () => {
    const cost = calculatedCost(Money.of(Decimal.fromInteger(10), 'KRW'))
    expect(assumedOutcomeCost(cost, '100', '0').cost.status).toBe('not_applicable')
    expect(assumedOutcomeCost(cost, null, '0.8').cost.status).toBe('unknown')
    const partial = assumedOutcomeCost(
      unknownCost('COST_INCOMPLETE', ['labor'], Money.of(Decimal.fromInteger(5), 'KRW')),
      '100',
      '0.8',
    ).cost
    expect(partial).toMatchObject({ status: 'unknown' })
    expect('knownPartial' in partial).toBe(false)
  })
})
