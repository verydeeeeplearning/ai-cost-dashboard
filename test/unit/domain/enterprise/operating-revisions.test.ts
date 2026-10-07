import { sizeProvisionedCapacity } from '@/domain/goodput/throughput'
import { differencePossibleRange } from '@/domain/enterprise/sensitivity'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { describe, expect, it } from 'vitest'
import {
  assertOperatingRecord,
  summarizeOperatingRecord,
} from '@/domain/enterprise/operating-revisions'
import { operatingRecordFixture } from '../../../support/enterprise-operations-fixtures'

describe('서버 운영 개정 계약', () => {
  it('같은 계산으로 160000분 기준, 70%와 60%를 다시 계산한다', () => {
    const r = operatingRecordFixture()
    expect(summarizeOperatingRecord(r).time.alternativeMinutes.toString()).toBe('154800')
    expect(
      summarizeOperatingRecord({
        ...r,
        assisted: { ...r.assisted, acceptedFraction: '0.6' },
      }).time.alternativeMinutes.toString(),
    ).toBe('164800')
    expect(summarizeOperatingRecord(r).humanTimeThreshold).toMatchObject({
      interpretation: 'human_time_threshold',
    })
  })
  it('동일 역할 원천을 용량 ID로 복제하지 못한다', () => {
    const r = operatingRecordFixture()
    expect(() =>
      assertOperatingRecord({
        ...r,
        model: {
          ...r.model,
          capacities: [...r.model.capacities, { ...r.model.capacities[0]!, id: 'duplicate' }],
        },
      }),
    ).toThrow()
  })
  it('64.8%는 같은 공수 함수의 시간 임계값이며 순공수0이다', () => {
    const r = operatingRecordFixture(),
      summary = summarizeOperatingRecord({
        ...r,
        assisted: { ...r.assisted, acceptedFraction: '0.648' },
      })
    expect(summary.time.netMinutes.toString()).toBe('0')
    if (summary.humanTimeThreshold.status !== 'no_unique_threshold')
      expect(summary.humanTimeThreshold.fraction.toString()).toBe('0.648')
    expect(summary.financialBreakEven.status).toBe('not_evaluated')
  })
  it('최소 임대 8칩의 비용은 q=0.125 경계에서 160→80으로 재계산하며 연속 임계값을 만들지 않는다', () => {
    const cost = (q: string) => {
      const capacity = sizeProvisionedCapacity({
        demand: Decimal.parse('100'),
        perChipQuantity: Decimal.parse('100').times(Decimal.parse(q)),
        rentalUnit: 8,
      })
      if (capacity.status !== 'calculated') throw new Error('합성 용량은 계산 가능해야 합니다.')
      return {
        chips: capacity.provisionedChips,
        cost: Money.of(
          Decimal.fromInteger(capacity.provisionedChips).times(Decimal.parse('10')),
          'KRW',
        ),
      }
    }
    expect(cost('0.124').chips).toBe(16n)
    expect(cost('0.124').cost.amount.toString()).toBe('160')
    expect(cost('0.125').chips).toBe(8n)
    expect(cost('0.125').cost.amount.toString()).toBe('80')
    expect(cost('0.13').cost.amount.toString()).toBe('80')
    expect(summarizeOperatingRecord(operatingRecordFixture()).financialBreakEven.status).toBe(
      'not_evaluated',
    )
  })
  it('독립 비용 구간은 -1~3백만원 가능 범위이며 확률을 만들지 않는다', () => {
    const m = (v: string) => Money.of(Decimal.parse(v), 'KRW')
    const result = differencePossibleRange(
      { minimum: m('10000000'), maximum: m('12000000') },
      { minimum: m('11000000'), maximum: m('13000000') },
    )
    expect(result.minimum.amount.toString()).toBe('-1000000')
    expect(result.maximum.amount.toString()).toBe('3000000')
    expect(result.interpretation).toBe('possible_range')
  })
})
