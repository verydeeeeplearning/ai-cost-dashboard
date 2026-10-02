import type { DeploymentOption, RentalPricingCondition } from '@/domain/entities/deployment-option'
import { evaluateEligibility } from '@/domain/policies/eligibility'
import type { Money } from '@/domain/value-objects/money'
import {
  evaluateMix,
  evaluateSingleChange,
  type MixEvaluation,
  type Selection,
} from './mix-evaluation'
import type { ScenarioModel } from './scenario-model'

/** 추천 조합 탐색의 기본 전수 탐색 한도다. 후보 조합 수가 한도 이하이면, 모든 조합을 평가한다. */
export const EXHAUSTIVE_SEARCH_LIMIT = 1_000

/**
 * 후보에서 제외한 사유다. 조건 미충족 대안은 조합 화면에서 이미 차단하므로, 기록하지 않는다. PRICING_CONDITION은 단가
 * 조건이 시나리오와 다른 GPU 임대 대안(하드웨어 대안)이다.
 */
export type ExclusionReason = 'UNCONFIRMED_CONDITION' | 'PRICING_CONDITION'

export interface ExcludedCandidate {
  readonly workloadId: string
  readonly optionId: string
  readonly reason: ExclusionReason
}

export interface MixRecommendation {
  readonly selection: Selection
  readonly evaluation: MixEvaluation
  /** 추천 조합의 누적 금액이다. 산정한 조합만 추천하므로, 항상 금액이 있다. */
  readonly total: Money
  readonly method: 'exhaustive' | 'coordinate'
  readonly excluded: readonly ExcludedCandidate[]
}

export interface RecommendedMixOptions {
  readonly exhaustiveLimit?: number
}

interface Scored {
  readonly selection: Selection
  readonly evaluation: MixEvaluation
  readonly total: Money
  readonly changes: number
}

/**
 * 조건을 충족하는 최저 비용 조합을 찾는다. 후보는 업무 조건을 충족하고, 확인 필요 조건이 없는 대안이며, 조합 평가
 * (evaluateMix)로 공유 GPU 비용을 포함한 누적 금액을 계산한다. 금액을 산정하지 못한 조합은 추천하지 않는다.
 * 후보 조합 수가 한도 이하이면, 전수 탐색하고, 넘으면, 선택 조합에서 시작해 업무 순서의 좌표 탐색을 개선이 없을 때까지
 * 반복한다. 합계가 같으면, 선택 조합과 다른 업무가 적은 조합을, 다음으로 기준정보의 대안 순서가 앞선 조합을 선택한다.
 * 후보가 없는 업무는 현재 선택을 유지한다.
 */
export function searchRecommendedMix(
  model: ScenarioModel,
  options: RecommendedMixOptions = {},
): MixRecommendation | undefined {
  const { candidates, excluded } = candidatesOf(model)
  const combinations = candidates.reduce((count, { optionIds }) => count * optionIds.length, 1)
  const limit = options.exhaustiveLimit ?? EXHAUSTIVE_SEARCH_LIMIT
  const best =
    combinations <= limit
      ? exhaustiveSearch(model, candidates)
      : coordinateSearch(model, candidates)
  if (best === undefined) {
    return undefined
  }
  const recommendation: MixRecommendation = {
    selection: best.selection,
    evaluation: best.evaluation,
    total: best.total,
    method: combinations <= limit ? 'exhaustive' : 'coordinate',
    excluded: Object.freeze(excluded),
  }
  return Object.freeze(recommendation)
}

interface Candidates {
  readonly workloadId: string
  readonly optionIds: readonly string[]
}

/**
 * 업무별 후보 대안이다. 업무 조건을 충족하고, 확인 필요 조건이 없으며, GPU 임대 대안이면, 단가 조건이 시나리오와 같은
 * 대안이고, 기준정보의 대안 순서를 따른다. 단가 조건이 다른 GPU 임대 대안을 다른 GPU 임대 대안과 함께 선택하면, 요약은
 * 기준안과 비교할 수 없으므로(PRICING_CONDITION), 추천 조합과 절감 기회의 후보에서 제외한다. 후보가 없는 업무는 현재
 * 선택만 후보로 둔다. 확인 필요 조건과 단가 조건 때문에 제외한 대안을 함께 반환한다.
 */
function candidatesOf(model: ScenarioModel): {
  readonly candidates: readonly Candidates[]
  readonly excluded: readonly ExcludedCandidate[]
} {
  const excluded: ExcludedCandidate[] = []
  const candidates = model.workloads.map((workload) => {
    const eligible = model.options.filter((option) => {
      const eligibility = evaluateEligibility(workload, option)
      if (!eligibility.eligible) {
        return false
      }
      if ((eligibility.unconfirmed ?? []).length > 0) {
        excluded.push({
          workloadId: workload.id,
          optionId: option.id,
          reason: 'UNCONFIRMED_CONDITION',
        })
        return false
      }
      if (hasOtherPricingCondition(option, model.input.pricingCondition)) {
        excluded.push({ workloadId: workload.id, optionId: option.id, reason: 'PRICING_CONDITION' })
        return false
      }
      return true
    })
    const current = model.input.selection[workload.id]
    return {
      workloadId: workload.id,
      optionIds:
        eligible.length === 0 && current !== undefined ? [current] : eligible.map(({ id }) => id),
    }
  })
  return { candidates, excluded }
}

/** GPU 임대 대안의 단가 조건이 시나리오의 단가 조건과 다르면, true다. 구매 대안과 API 대안은 비교하지 않는다. */
function hasOtherPricingCondition(
  option: DeploymentOption,
  pricingCondition: RentalPricingCondition,
): boolean {
  return (
    option.kind === 'gpu' &&
    option.acquisition.kind === 'rental' &&
    option.acquisition.pricingCondition !== pricingCondition
  )
}

/** 요약에 표시하는 절감 기회의 최대 수다. */
export const SAVINGS_OPPORTUNITY_LIMIT = 5

export interface SavingsOpportunity {
  readonly workloadId: string
  readonly fromOptionId: string
  readonly toOptionId: string
  /** 선택 조합의 누적 금액 - 바꾼 조합의 누적 금액이다. 항상 양수다. */
  readonly reduction: Money
}

/**
 * 업무별로 대안 1개만 바꿨을 때 누적 금액이 줄어드는 변경이다. 후보는 추천 조합과 같은 규칙으로 정하고, 감소액이 큰
 * 순서로 최대 5개를 반환한다. 감소액이 같으면, 업무 순서와 대안 순서를 따른다. 선택 조합의 금액을 산정하지 못하면,
 * 감소액을 계산할 수 없으므로, 빈 목록이다.
 */
export function listSavingsOpportunities(
  model: ScenarioModel,
  selected: MixEvaluation,
): readonly SavingsOpportunity[] {
  if (selected.cumulative.status !== 'calculated') {
    return []
  }
  const base = selected.cumulative.value
  const opportunities = candidatesOf(model).candidates.flatMap(({ workloadId, optionIds }) => {
    const fromOptionId = selected.selection[workloadId] ?? ''
    return optionIds.flatMap((toOptionId) => {
      if (toOptionId === fromOptionId) {
        return []
      }
      const changed = evaluateSingleChange(model, selected, workloadId, toOptionId).cumulative
      if (changed.status !== 'calculated') {
        return []
      }
      const reduction = base.minus(changed.value)
      return !reduction.isZero() && !reduction.isNegative()
        ? [{ workloadId, fromOptionId, toOptionId, reduction }]
        : []
    })
  })
  return Object.freeze(
    opportunities
      .map((item, index) => ({ item, index }))
      .sort((a, b) => b.item.reduction.compare(a.item.reduction) || a.index - b.index)
      .slice(0, SAVINGS_OPPORTUNITY_LIMIT)
      .map(({ item }) => Object.freeze(item)),
  )
}

function exhaustiveSearch(
  model: ScenarioModel,
  candidates: readonly Candidates[],
): Scored | undefined {
  let best: Scored | undefined
  const visit = (index: number, partial: Record<string, string>) => {
    const next = candidates[index]
    if (next === undefined) {
      best = better(best, score(model, { ...partial }))
      return
    }
    for (const optionId of next.optionIds) {
      visit(index + 1, { ...partial, [next.workloadId]: optionId })
    }
  }
  visit(0, {})
  return best
}

function coordinateSearch(
  model: ScenarioModel,
  candidates: readonly Candidates[],
): Scored | undefined {
  let current = score(model, startingSelection(model, candidates))
  for (;;) {
    let improved = false
    for (const { workloadId, optionIds } of candidates) {
      for (const optionId of optionIds) {
        const base = current?.selection ?? startingSelection(model, candidates)
        if (base[workloadId] === optionId) {
          continue
        }
        const next = better(current, score(model, { ...base, [workloadId]: optionId }))
        if (next !== current) {
          current = next
          improved = true
        }
      }
    }
    if (!improved) {
      return current
    }
  }
}

/** 좌표 탐색의 시작 조합이다. 현재 선택이 후보가 아니면, 해당 업무의 첫 후보로 바꾼다. */
function startingSelection(model: ScenarioModel, candidates: readonly Candidates[]): Selection {
  return Object.fromEntries(
    candidates.map(({ workloadId, optionIds }) => {
      const current = model.input.selection[workloadId]
      const start =
        current !== undefined && optionIds.includes(current) ? current : (optionIds[0] ?? current)
      return [workloadId, start ?? '']
    }),
  )
}

function score(model: ScenarioModel, selection: Selection): Scored | undefined {
  const evaluation = evaluateMix(model, selection, 'candidate')
  if (evaluation.cumulative.status !== 'calculated') {
    return undefined
  }
  const changes = model.workloads.filter(
    ({ id }) => selection[id] !== model.input.selection[id],
  ).length
  return { selection, evaluation, total: evaluation.cumulative.value, changes }
}

/** 합계가 낮은 조합, 합계가 같으면, 선택 조합과 다른 업무가 적은 조합이다. 모두 같으면, 먼저 찾은 조합을 유지한다. */
function better(current: Scored | undefined, next: Scored | undefined): Scored | undefined {
  if (next === undefined) {
    return current
  }
  if (current === undefined) {
    return next
  }
  const order = next.total.compare(current.total)
  if (order !== 0) {
    return order < 0 ? next : current
  }
  return next.changes < current.changes ? next : current
}
