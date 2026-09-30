import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { ReferenceRelease } from './reference-release'

/** 가격 판단에 사용하는 대안의 내용이다. 표시 이름은 가격이 아니므로 비교에서 뺀다. */
function priceContentOf(option: ReferenceRelease['options'][number]): string {
  return canonicalJson({ ...option, name: undefined })
}

/** 선택 조합과 기준안이 사용하는 대안 ID다. 이름 순서로 정렬한다. */
export function usedOptionIds(input: ScenarioInput): string[] {
  return [
    ...new Set([...Object.values(input.selection), ...Object.values(input.baselineSelection)]),
  ].sort()
}

/**
 * 두 버전 사이에 사용 중인 대안의 가격 변경과 중단을 찾는다. 이전 버전에 없던 대안이나 가격 내용이 다른 대안은 변경,
 * 새 버전에 없는 대안은 중단이다. 가격 변경 알림(UC23)과 결론 영향 표시(2D 6-3)가 같은 판단을 사용한다.
 */
export function optionPriceChanges(
  previous: ReferenceRelease,
  current: ReferenceRelease,
  used: readonly string[],
): { readonly changedOptionIds: string[]; readonly discontinuedOptionIds: string[] } {
  const changedOptionIds: string[] = []
  const discontinuedOptionIds: string[] = []
  for (const optionId of used) {
    const before = previous.options.find((option) => option.id === optionId)
    const after = current.options.find((option) => option.id === optionId)
    if (after === undefined) discontinuedOptionIds.push(optionId)
    else if (before === undefined || priceContentOf(before) !== priceContentOf(after))
      changedOptionIds.push(optionId)
  }
  return { changedOptionIds, discontinuedOptionIds }
}
