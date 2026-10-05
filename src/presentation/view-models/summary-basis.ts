import type { MoneyDto } from '@/application/dtos/common'
import type { RecommendedMixDto, SelectionChangeDto } from '@/application/dtos/decision-summary'
import type { ScenarioInput } from '@/application/dtos/scenario-input'

/**
 * 요약 화면을 추천 조합 기준으로 계산할 때 사용하는 입력이다. 시나리오는 선택만 추천 조합으로 바꾸고, 차이는 추천 조합의
 * 누적 금액에서 선택 조합의 누적 금액을 뺀 값(음수)이다.
 */
export interface RecommendedBasis {
  readonly scenario: ScenarioInput
  readonly changes: readonly SelectionChangeDto[]
  readonly difference: MoneyDto
}

/** 시나리오의 선택에 업무별 변경을 적용한다. 추천 조합 적용과 추천 기준 계산이 같은 규칙을 사용한다. */
export function withSelectionChanges(
  scenario: ScenarioInput,
  changes: readonly SelectionChangeDto[],
): ScenarioInput {
  return {
    ...scenario,
    selection: {
      ...scenario.selection,
      ...Object.fromEntries(changes.map((item) => [item.workloadId, item.toOptionId])),
    },
  }
}

/**
 * 추천 조합이 선택 조합보다 저렴할 때의 차이(음수)다. 추천 조합이 없거나, 변경할 업무가 없거나, 차이가 0 이상이거나,
 * 차이를 산정하지 못하면 반환하지 않는다.
 */
export function cheaperDifferenceOf(
  recommendedMix: RecommendedMixDto | undefined,
): MoneyDto | undefined {
  if (recommendedMix === undefined || recommendedMix.changes.length === 0) return undefined
  const difference = recommendedMix.differenceFromSelected
  if (difference.status !== 'calculated' || Number(difference.value.amount) >= 0) return undefined
  return difference.value
}

/**
 * 추천 조합이 선택 조합보다 저렴하면 추천 조합 기준의 계산 입력을 반환한다. 추천 조합이 없거나, 변경할 업무가 없거나,
 * 차이가 0 이상이거나, 차이를 산정하지 못하면 선택 조합을 기준으로 유지하므로 반환하지 않는다.
 */
export function recommendedBasisOf(
  scenario: ScenarioInput,
  recommendedMix: RecommendedMixDto | undefined,
): RecommendedBasis | undefined {
  const difference = cheaperDifferenceOf(recommendedMix)
  if (recommendedMix === undefined || difference === undefined) return undefined
  return {
    scenario: withSelectionChanges(scenario, recommendedMix.changes),
    changes: recommendedMix.changes,
    difference,
  }
}
