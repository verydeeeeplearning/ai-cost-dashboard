import {
  checkComparability,
  comparisonSubjectOf,
  type Comparability,
} from '@/domain/policies/comparability'
import { buildDeploymentMix, type MixInput, type MixResult } from '@/domain/services/mix'
import { sumCosts, type CostValue } from '@/domain/value-objects/cost-value'
import type { ScenarioModel } from './scenario-model'

export type Selection = Readonly<Record<string, string>>

export interface MixEvaluation {
  readonly selection: Selection
  readonly result: MixResult
  /** 모든 기간의 합계를 더한 누적 금액이다. 마지막 기간의 누적 TCO와 같다. */
  readonly cumulative: CostValue
}

/** 선택 조합의 비용을 계산 엔진으로 계산한다. */
export function evaluateMix(model: ScenarioModel, selection: Selection): MixEvaluation {
  return evaluateMixInput(mixInputOf(model, selection))
}

/**
 * 선택 조합에서 업무 1개의 대안만 바꾼 조합을 평가한다. 바꾸려는 대안이 현재 선택과 같으면, 이미 평가한 선택 조합을
 * 재사용한다. 조합 화면의 선택 시 합계와 요약의 절감 기회가 같은 값을 사용한다.
 */
export function evaluateSingleChange(
  model: ScenarioModel,
  selected: MixEvaluation,
  workloadId: string,
  optionId: string,
): MixEvaluation {
  return selected.selection[workloadId] === optionId
    ? selected
    : evaluateMix(model, { ...selected.selection, [workloadId]: optionId })
}

/** 계산 모델과 선택 조합을 계산 엔진의 입력으로 바꾼다. */
export function mixInputOf(model: ScenarioModel, selection: Selection): MixInput {
  return {
    workloads: model.workloads,
    options: model.options,
    periods: model.periods.map(({ periodId, months, employees }) => ({
      periodId,
      months,
      employees,
    })),
    demands: model.demands.map(({ workloadId, periodId, result: demand }) => ({
      workloadId,
      periodId,
      monthly: demand.monthly,
      users: demand.users,
      monthlyRequests: demand.monthlyRequests,
    })),
    selection,
  }
}

/** 계산 엔진의 입력으로 조합 비용을 계산한다. 최적화 실험처럼 입력을 바꾼 복사본을 계산할 때 사용한다. */
export function evaluateMixInput(input: MixInput): MixEvaluation {
  const result = buildDeploymentMix(input)
  const evaluation: MixEvaluation = {
    selection: input.selection,
    result,
    cumulative: sumCosts(result.periods.map(({ total }) => total)),
  }
  return Object.freeze(evaluation)
}

/** 업무 하나에 배분된 기간별 금액이다. 기간 순서를 따른다. */
export function workloadPeriodCosts(result: MixResult, workloadId: string): CostValue[] {
  return result.periods.flatMap(({ workloads }) =>
    workloads.filter((item) => item.workloadId === workloadId).map(({ cost }) => cost),
  )
}

export function workloadCumulative(result: MixResult, workloadId: string): CostValue {
  return sumCosts(workloadPeriodCosts(result, workloadId))
}

/**
 * 선택 조합과 기준안 중 누적 금액이 낮은 쪽이다. 두 금액이 모두 산정 값이어야 판단한다.
 * 금액이 같으면 선택 조합을 유지한다. 전환 지점 탐색과 같게 '이하'를 기준으로 판단하기 때문이다.
 */
export type Preference = 'selection' | 'baseline' | 'undetermined'

export function preferenceOf(selection: CostValue, baseline: CostValue): Preference {
  if (selection.status !== 'calculated' || baseline.status !== 'calculated') {
    return 'undetermined'
  }
  return selection.value.compare(baseline.value) <= 0 ? 'selection' : 'baseline'
}

export interface ComparabilityResult extends Comparability {
  /** 점검한 대안이다. 기준정보의 대안 순서를 따른다. */
  readonly optionIds: readonly string[]
}

/** 여러 조합에 포함된 대안이 같은 조건으로 계산되었는지 점검한다. */
export function comparabilityOf(
  model: ScenarioModel,
  selections: readonly Selection[],
  demandBasisId: string,
): ComparabilityResult {
  const selectedIds = new Set(selections.flatMap((selection) => Object.values(selection)))
  const options = model.options.filter(({ id }) => selectedIds.has(id))
  const result: ComparabilityResult = {
    ...checkComparability(options.map((option) => comparisonSubjectOf(option, demandBasisId))),
    optionIds: Object.freeze(options.map(({ id }) => id)),
  }
  return Object.freeze(result)
}
