import type { AssumptionRange } from '@/application/reference-data/reference-release'
import type { DecisionCondition } from '@/domain/services/decision-statement'
import { rankSensitivity, type SensitivityOutcome } from '@/domain/services/sensitivity'
import { firstIntegerWhere } from '@/domain/shared/integer-search'
import { DECISION_CONDITION_CODES } from '@/domain/shared/reason-codes'
import type { CostValue } from '@/domain/value-objects/cost-value'
import type { Decimal } from '@/domain/value-objects/decimal'
import { evaluateMix, preferenceOf, type Preference } from './mix-evaluation'
import { required } from './required'
import { buildScenarioModel, type ModelOptions, type ScenarioModel } from './scenario-model'

/** 가정 하나를 특정 값으로 바꿔 계산한 선택 조합의 누적 금액과 기준안 대비 우열이다. */
export interface AssumptionOutcome {
  readonly total: CostValue
  readonly preference: Preference
}

export interface AssumptionAssessment {
  readonly range: AssumptionRange
  readonly low: AssumptionOutcome
  readonly base: AssumptionOutcome
  readonly high: AssumptionOutcome
  readonly swing: CostValue
  readonly changesDecision: boolean
}

/** 시나리오의 선택 조합과 기준안을 계산 엔진으로 계산해 우열을 정한다. */
export function outcomeOf(model: ScenarioModel): AssumptionOutcome {
  const selected = evaluateMix(model, model.input.selection, 'selected').cumulative
  const baseline = evaluateMix(model, model.input.baselineSelection, 'baseline').cumulative
  return Object.freeze({ total: selected, preference: preferenceOf(selected, baseline) })
}

function outcomeWith(model: ScenarioModel, options: ModelOptions): AssumptionOutcome {
  return outcomeOf(buildScenarioModel(model.input, model.release, options, model.hardware))
}

/**
 * 기준정보의 가정 범위마다 낮음·높음 값으로 다시 계산하고, 선택 조합 누적 금액의 변화 폭이 큰 순서로 정렬한다.
 * 낮음이나 높음 값에서 선택 조합과 기준안의 우열이 기준 값과 달라지면 결론에 영향을 주는 가정이다.
 */
export function assessAssumptions(
  model: ScenarioModel,
  base: AssumptionOutcome,
): AssumptionAssessment[] {
  const outcomes = model.release.assumptionRanges.map((range) => ({
    range,
    low: outcomeWith(model, { adjustment: range.low }),
    base,
    high: outcomeWith(model, { adjustment: range.high }),
  }))
  const sensitivity = (outcome: AssumptionOutcome): SensitivityOutcome => ({
    total: outcome.total,
    preferredOptionId: outcome.preference,
  })
  return rankSensitivity(
    outcomes.map(({ range, low, high }) => ({
      assumptionId: range.assumptionId,
      low: sensitivity(low),
      base: sensitivity(base),
      high: sensitivity(high),
    })),
  ).map((entry) => {
    const outcome = required(
      outcomes.find(({ range }) => range.assumptionId === entry.assumptionId),
      `assumptionRanges.${entry.assumptionId}`,
    )
    return Object.freeze({ ...outcome, swing: entry.swing, changesDecision: entry.changesDecision })
  })
}

/** GPU 처리량 가정이다. 낮음·높음 값이 모두 처리량 배수인 가정 범위다. */
export interface ThroughputAssessment extends AssumptionAssessment {
  readonly lowFactor: Decimal
  readonly highFactor: Decimal
}

export function throughputAssessmentOf(
  assessments: readonly AssumptionAssessment[],
): ThroughputAssessment | undefined {
  for (const assessment of assessments) {
    const { low, high } = assessment.range
    if (low.kind === 'throughput_multiplier' && high.kind === 'throughput_multiplier') {
      return Object.freeze({ ...assessment, lowFactor: low.factor, highFactor: high.factor })
    }
  }
  return undefined
}

/**
 * 결론이 유지되는 GPU 처리량 조건을 찾는다. 가정 범위의 낮음·높음 처리량 사이에서 탐색 단위의 배수를
 * 이진 탐색해, 선택 조합과 기준안의 우열이 높은 처리량의 우열과 같아지는 최소 처리량을 계산 엔진으로 찾는다.
 * 기준 처리량의 우열이 높은 처리량과 같으면 그 처리량 이상에서, 다르면 그 처리량 미만에서 결론이 유지된다.
 * 이진 탐색은 처리량이 높아질수록 우열이 한 번만 바뀐다고 가정한다. 선택 조합과 기준안이 모두 단위 크기가 다른
 * GPU 대안을 포함하면 우열이 여러 번 바뀔 수 있으므로, 이때의 조건 값은 근삿값이다.
 */
export function throughputConditions(
  model: ScenarioModel,
  assessment: ThroughputAssessment,
  subjectIds: readonly string[],
): DecisionCondition[] {
  const step = model.release.defaults.crossover.thresholdStep
  const base = model.throughput.tokensPerGpuPerMonth
  const count = firstIntegerWhere(
    base.times(assessment.lowFactor).dividedBy(step).ceil(),
    base.times(assessment.highFactor).dividedBy(step).floor(),
    (candidate) =>
      outcomeWith(model, { throughput: candidate.times(step) }).preference ===
      assessment.high.preference,
  )
  if (count === undefined) {
    return []
  }
  const atLeast = assessment.base.preference === assessment.high.preference
  const found = count.times(step)
  // 기준 처리량에서 이미 결론이 유지되므로 하한 조건은 기준 처리량보다 클 수 없다.
  // 기준 처리량이 탐색 단위의 배수가 아니면 탐색한 값이 기준 처리량보다 클 수 있어 기준 처리량으로 줄인다.
  const value = (atLeast && found.compare(base) > 0 ? base : found).toString()
  const code = atLeast
    ? DECISION_CONDITION_CODES.throughputAtLeast
    : DECISION_CONDITION_CODES.throughputBelow
  return subjectIds.map((subjectId) => Object.freeze({ code, subjectId, value }))
}
