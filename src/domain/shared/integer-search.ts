import { Decimal } from '@/domain/value-objects/decimal'

const TWO = Decimal.fromInteger(2)

/**
 * 조건을 만족하는 가장 작은 정수를 이진 탐색으로 찾는다. 조건은 구간 안에서 거짓에서 참으로 한 번만
 * 바뀌어야 한다. 구간이 비었거나 상한에서도 조건을 만족하지 않으면 값이 없다.
 */
export function firstIntegerWhere(
  lower: Decimal,
  upper: Decimal,
  satisfies: (value: Decimal) => boolean,
): Decimal | undefined {
  if (lower.compare(upper) > 0 || !satisfies(upper)) {
    return undefined
  }
  let low = lower
  let high = upper
  while (low.compare(high) < 0) {
    const middle = low.plus(high).dividedBy(TWO).floor()
    if (satisfies(middle)) {
      high = middle
    } else {
      low = middle.plus(Decimal.ONE)
    }
  }
  return high
}
