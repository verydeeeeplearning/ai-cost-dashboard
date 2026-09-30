import type { DecisionSummaryDto } from '@/application/dtos/decision-summary'
import type { PriceImpactDto } from '@/application/dtos/price-impact'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { Result } from '@/application/errors'
import { optionPriceChanges, usedOptionIds } from '@/application/reference-data/price-changes'
import {
  prepareScenario,
  runUseCase,
  type ScenarioDependencies,
} from '@/application/scenario/prepare-scenario'
import { composeSummary } from './compose-decision-summary'
import { ChangeReferenceVersion } from './reference-versions'

/** 기준안 대비 선택 조합의 방향이다. 낮음, 같음, 높음, 비교 불가로 나눈다. */
function savingsDirection(summary: DecisionSummaryDto): string {
  const difference = summary.savings.difference
  if (difference.status !== 'calculated') return 'unknown'
  const amount = Number(difference.value.amount)
  return amount < 0 ? 'lower' : amount > 0 ? 'higher' : 'same'
}

/**
 * 결론을 비교하는 키다. 결정 질문마다 결론 상태와 제시한 조합, 기준안 대비 방향, 권장 조합을 기록한다. 금액만 바뀌고 이
 * 항목이 같으면 결론은 바뀌지 않은 것이다.
 */
export function conclusionKey(summary: DecisionSummaryDto): string {
  return JSON.stringify([
    summary.statements.map((statement) => [
      statement.questionType,
      statement.status,
      statement.recommendation?.selection ?? null,
    ]),
    savingsDirection(summary),
    summary.recommendedMix?.selection ?? null,
  ])
}

/**
 * 시나리오를 새 가격 버전으로 바꿨을 때 선택 조합에 영향을 주는 가격 변경 건수, 변경 전후 누적 필요 예산, 결론 변경
 * 여부를 계산한다. 입력은 바꾸지 않으며, 화면은 사용자가 전환을 선택하기 전에 이 결과를 표시한다.
 */
export class PreviewPriceImpact {
  constructor(private readonly dependencies: ScenarioDependencies) {}

  execute(scenario: ScenarioInput, targetReleaseId: string): Promise<Result<PriceImpactDto>> {
    return runUseCase(async () => {
      const { referenceData } = this.dependencies
      const [previous, current] = await Promise.all([
        referenceData.getRelease(scenario.releaseId),
        referenceData.getRelease(targetReleaseId),
      ])
      const changes = optionPriceChanges(previous, current, usedOptionIds(scenario))
      const before = composeSummary(await prepareScenario(scenario, this.dependencies))
      const changed = await new ChangeReferenceVersion({ referenceData }).execute(
        scenario,
        targetReleaseId,
      )
      if (!changed.ok) throw changed.error
      if (changed.value.kind === 'reset_required')
        return {
          targetReleaseId,
          ...changes,
          comparable: false,
          before: before.budget.cumulative,
          after: null,
          conclusionChanged: null,
        }
      const after = composeSummary(await prepareScenario(changed.value.scenario, this.dependencies))
      return {
        targetReleaseId,
        ...changes,
        comparable: true,
        before: before.budget.cumulative,
        after: after.budget.cumulative,
        conclusionChanged: conclusionKey(before) !== conclusionKey(after),
      }
    })
  }
}
