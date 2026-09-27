/** 객체의 속성을 이름의 코드 단위 순서로 정렬해 직렬화한다. 배열의 항목 순서는 유지한다. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) =>
    item !== null && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(
          Object.entries(item).toSorted(([left], [right]) => compareText(left, right)),
        )
      : item,
  )
}

/** 서로 다른 문자열을 실행 환경의 언어 설정과 관계없는 코드 단위 순서로 비교한다. */
export function compareText(left: string, right: string): number {
  return left < right ? -1 : 1
}
