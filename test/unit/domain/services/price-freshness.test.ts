import { describe, expect, it } from 'vitest'
import { InvalidArgumentError } from '@/domain/errors/domain-error'
import { daysSince, oldestCheckedOn, priceFreshnessOf } from '@/domain/services/price-freshness'

describe('가격 신선도(2D 6-3)', () => {
  it.each([
    ['2026-09-30', 0, 'fresh'],
    ['2026-08-31', 30, 'fresh'],
    ['2026-08-30', 31, 'check'],
    ['2026-07-02', 90, 'check'],
    ['2026-07-01', 91, 'stale'],
  ] as const)('%s 확인은 %i일 경과이고 %s다', (checkedOn, days, freshness) => {
    // Act and Assert
    expect(daysSince(checkedOn, '2026-09-30')).toBe(days)
    expect(priceFreshnessOf(checkedOn, '2026-09-30')).toBe(freshness)
  })

  it('확인일이 기준일보다 늦으면 0일로 보고 최신이다', () => {
    // Act and Assert
    expect(daysSince('2026-10-02', '2026-09-30')).toBe(0)
    expect(priceFreshnessOf('2026-10-02', '2026-09-30')).toBe('fresh')
  })

  it('윤년과 월 경계를 달력 날짜로 계산한다', () => {
    // Act and Assert
    expect(daysSince('2028-02-28', '2028-03-01')).toBe(2)
  })

  it.each(['2026-9-30', '2026-02-30', 'today'])('%s 같은 잘못된 날짜는 거부한다', (value) => {
    // Act and Assert
    expect(() => daysSince(value, '2026-09-30')).toThrow(InvalidArgumentError)
  })

  it('사용한 가격 중 가장 오래된 확인일을 반환하고, 가격이 없으면 null이다', () => {
    // Act and Assert
    expect(oldestCheckedOn(['2026-09-01', '2026-06-15', '2026-09-29'])).toBe('2026-06-15')
    expect(oldestCheckedOn([])).toBeNull()
  })
})
