/** 두 지수(left, right)를 모두 가진 모델이다. 값이 없으면 비교에서 제외한다. */
export interface PairedScore {
  readonly name: string
  readonly left: number | undefined
  readonly right: number | undefined
}

/** left 지수로 higher가 lower보다 높지만, right 지수로는 lower가 더 높은 모델 쌍이다. */
export interface OrderInversion {
  readonly higher: string
  readonly lower: string
}

/**
 * 두 지수의 순서가 반대인 모델 쌍을 찾는다. 한쪽 지수가 없거나, 어느 한쪽 지수의 값이 같은 쌍은 순서를 판단할 수
 * 없으므로 제외한다. 결과는 left 지수가 높은 모델 순서다.
 */
export function orderInversions(scores: readonly PairedScore[]): OrderInversion[] {
  const complete = scores
    .flatMap(({ name, left, right }) =>
      left === undefined || right === undefined ? [] : [{ name, left, right }],
    )
    .toSorted((a, b) => b.left - a.left)
  const inversions: OrderInversion[] = []
  for (const [index, higher] of complete.entries()) {
    for (const lower of complete.slice(index + 1)) {
      if (higher.left > lower.left && higher.right < lower.right) {
        inversions.push({ higher: higher.name, lower: lower.name })
      }
    }
  }
  return inversions
}
