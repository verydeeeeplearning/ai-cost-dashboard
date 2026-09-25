/**
 * 검사를 통과한 입력에서 반드시 있는 값을 꺼낸다. 값이 없으면 입력 검사나 계산 엔진의 결함이므로
 * 사용자 입력 오류로 반환하지 않고 예외를 던진다.
 */
export function required<T>(value: T | undefined, description: string): T {
  if (value === undefined) {
    throw new Error(`검사를 통과한 입력에 없는 값이다: ${description}`)
  }
  return value
}
