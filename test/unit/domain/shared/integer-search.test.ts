import { describe, expect, it } from 'vitest'
import { firstIntegerWhere } from '@/domain/shared/integer-search'
import { d } from '../../../support/values'

describe('firstIntegerWhere', () => {
  it('조건을 만족하는 가장 작은 정수를 찾는다', () => {
    expect(
      firstIntegerWhere(d('1'), d('100'), (value) => value.compare(d('37')) >= 0)?.toString(),
    ).toBe('37')
  })

  it('하한부터 조건을 만족하면 하한을 반환한다', () => {
    expect(firstIntegerWhere(d('5'), d('9'), () => true)?.toString()).toBe('5')
  })

  it.each<[string, string, string]>([
    ['상한에서도 조건을 만족하지 않는 경우', '1', '10'],
    ['구간이 빈 경우', '10', '1'],
  ])('값이 없다: %s', (_label, lower, upper) => {
    expect(firstIntegerWhere(d(lower), d(upper), (value) => value.compare(d('20')) >= 0)).toBe(
      undefined,
    )
  })
})
