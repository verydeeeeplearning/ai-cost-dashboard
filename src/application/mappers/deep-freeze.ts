/** DTO를 속성까지 모두 동결한다. DTO는 순환 참조가 없는 일반 객체와 배열로만 구성한다. */
export function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const item of Object.values(value)) {
      deepFreeze(item)
    }
    Object.freeze(value)
  }
  return value
}
