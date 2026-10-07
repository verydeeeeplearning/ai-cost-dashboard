import { describe, expect, it } from 'vitest'
import { allocateResourceCost } from '@/domain/enterprise/resource-allocation'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
describe('T05·T06·T12 고정 배부 oracle', () => {
  it('200만원의60/30과 미배분10을 보존하고 신규 0가중치의 균등 배부를 만들지 않는다', () => {
    const money = Money.of(Decimal.parse('2000000'), 'KRW')
    const result = allocateResourceCost(
      money,
      [
        { id: id(1), weight: '0.6' },
        { id: id(2), weight: '0.3' },
      ],
      { kind: 'fixed_ratio', minorUnit: '1' },
    )
    expect(result.allocations.map((row) => row.amount.amount.toString())).toEqual([
      '1200000',
      '600000',
    ])
    expect(result.unallocated.amount.toString()).toBe('200000')
    expect(result.total.amount.toString()).toBe('2000000')
    const zero = allocateResourceCost(
      money,
      [
        { id: id(1), weight: '0' },
        { id: id(2), weight: '0' },
      ],
      { kind: 'weighted', minorUnit: '1' },
    )
    expect(zero.allocations.map((row) => row.amount.amount.toString())).toEqual(['0', '0'])
    expect(zero.unallocated.amount.toString()).toBe('2000000')
  })
})
