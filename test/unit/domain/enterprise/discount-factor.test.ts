import { describe, expect, it } from 'vitest'
import {
  actual365FixedDays,
  discountInterval,
  rational,
  roundRational12,
} from '@/domain/enterprise/discount-factor'

const dated = {
  kind: 'dated_effective_annual' as const,
  version: 1 as const,
  rate: '0.1',
  allowNegativeRate: false,
  originDate: '2026-01-01',
  dayCount: 'actual_365_fixed' as const,
  timeZone: 'UTC' as const,
}
describe('BigInt 할인 유리수·경계 정책', () => {
  it.each([
    [1n, 2000000000000n, '0'],
    [3n, 2000000000000n, '0.000000000002'],
    [-1n, 2000000000000n, '0'],
    [-3n, 2000000000000n, '-0.000000000002'],
    [50000000n, 121n, '413223.140495867769'],
  ] as const)('독립 분수 %s/%s의 최종 half-even은 %s다', (n, d, expected) => {
    expect(roundRational12(rational(n, d)).toString()).toBe(expected)
  })
  it('분수 지수의 상하한이 고정 고정밀 oracle를 같은12자리로 반올림한다', () => {
    const result = discountInterval(dated, { at: '2026-07-02T00:00:00Z' })
    expect(result.status).toBe('calculated')
    if (result.status === 'calculated') {
      expect(roundRational12(result.interval.lower).toString()).toBe('0.95358708325')
      expect(roundRational12(result.interval.upper).toString()).toBe('0.95358708325')
    }
  })
  it('명시한 root 반복 상한으로 수렴하지 않으면 근사값을 성공으로 반환하지 않는다', () => {
    expect(
      discountInterval(dated, { at: '2026-07-02T00:00:00Z' }, { maxRootIterations: 0 }),
    ).toEqual({ status: 'unknown', reasonCode: 'DISCOUNT_PRECISION_FAILED' })
  })
  it('윤년은366일을 유지하고 시간대가 같은 실시간을 가리키면 같은일수다', () => {
    expect(actual365FixedDays('2024-01-01', '2025-01-01T00:00:00Z')).toBe(366)
    expect(actual365FixedDays('2026-01-01', '2026-07-02T09:00:00+09:00')).toBe(182)
    expect(actual365FixedDays('2026-02-30', '2026-07-02T00:00:00Z')).toBeNull()
    expect(actual365FixedDays('2026-01-01', '2026-07-02T12:00:00Z')).toBeNull()
  })
  it('periodic1200와dated36500일의 경계는지원하고 초과는보류한다', () => {
    expect(
      discountInterval(
        { kind: 'periodic_discrete', version: 1, rate: '0', allowNegativeRate: false },
        { at: '2026-01-01T00:00:00Z', periodIndex: 1200 },
      ).status,
    ).toBe('calculated')
    expect(
      discountInterval(
        { kind: 'periodic_discrete', version: 1, rate: '0', allowNegativeRate: false },
        { at: '2026-01-01T00:00:00Z', periodIndex: 1201 },
      ),
    ).toEqual({ status: 'unknown', reasonCode: 'DISCOUNT_SUPPORT_LIMIT' })
    const at = (days: number) =>
      new Date(Date.parse('2026-01-01T00:00:00Z') + days * 86400000).toISOString()
    expect(discountInterval({ ...dated, rate: '0' }, { at: at(36500) }).status).toBe('calculated')
    expect(discountInterval({ ...dated, rate: '0' }, { at: at(36501) })).toEqual({
      status: 'unknown',
      reasonCode: 'DISCOUNT_SUPPORT_LIMIT',
    })
  })
})
