import { mergeMissingReasons } from '@/domain/shared/missing-reasons'
import {
  calculatedCost,
  isCalculated,
  notApplicableCost,
  unknownCost,
  type CostValue,
  type NotApplicableCost,
  type UnknownCost,
} from '@/domain/value-objects/cost-value'
import type { Money } from '@/domain/value-objects/money'

/** 가정 하나를 특정 값으로 바꿔 계산한 결과다. */
export interface SensitivityOutcome {
  readonly total: CostValue
  /** 이 값에서 비용이 가장 낮은 대안이나 조합의 ID다. */
  readonly preferredOptionId: string
}

export interface SensitivityInput {
  readonly assumptionId: string
  readonly low: SensitivityOutcome
  readonly base: SensitivityOutcome
  readonly high: SensitivityOutcome
}

export interface SensitivityEntry extends SensitivityInput {
  /** 낮음·기준·높음 총비용 중 최댓값과 최솟값의 차이다. */
  readonly swing: CostValue
  /** 낮음이나 높음 값에서 선호 대안이 기준 값과 달라지면 true다. */
  readonly changesDecision: boolean
}

/**
 * 가정별 총비용 변화 폭을 계산하고 영향이 큰 순서로 정렬한다. 변화 폭이 같으면 입력 순서를 유지하고,
 * 변화 폭이 산정 값이 아닌 가정은 입력 순서대로 목록 끝에 둔다.
 */
export function rankSensitivity(inputs: readonly SensitivityInput[]): readonly SensitivityEntry[] {
  const entries = inputs.map((input) => {
    const entry: SensitivityEntry = {
      ...input,
      swing: swingOf([input.low.total, input.base.total, input.high.total]),
      changesDecision: [input.low, input.high].some(
        (outcome) => outcome.preferredOptionId !== input.base.preferredOptionId,
      ),
    }
    return Object.freeze(entry)
  })
  const ranked = entries
    .flatMap((entry) => (isCalculated(entry.swing) ? [{ entry, swing: entry.swing.value }] : []))
    .toSorted((left, right) => right.swing.compare(left.swing))
    .map(({ entry }) => entry)
  const unranked = entries.filter((entry) => !isCalculated(entry.swing))
  return Object.freeze([...ranked, ...unranked])
}

/**
 * 변화 폭을 계산한다. 적용 불가 값이 있으면 변화 폭도 같은 사유의 적용 불가이고, 미산정 값이 있으면
 * 변화 폭도 미산정이다. 미산정 값의 부분합으로 변화 폭을 계산하지 않는다.
 */
function swingOf(totals: readonly CostValue[]): CostValue {
  const amounts = totals.filter(isCalculated).map((total) => total.value)
  if (amounts.length === totals.length) {
    return calculatedCost(largest(amounts).minus(smallest(amounts)))
  }
  const notApplicable = totals.find(
    (total): total is NotApplicableCost => total.status === 'not_applicable',
  )
  if (notApplicable !== undefined) {
    return notApplicableCost(notApplicable.reasonCode)
  }
  const merged = mergeMissingReasons(
    totals.filter((total): total is UnknownCost => total.status === 'unknown'),
  )
  return unknownCost(merged.reasonCode, merged.missingFields)
}

function largest(amounts: readonly Money[]): Money {
  return amounts.reduce((max, amount) => (amount.compare(max) > 0 ? amount : max))
}

function smallest(amounts: readonly Money[]): Money {
  return amounts.reduce((min, amount) => (amount.compare(min) < 0 ? amount : min))
}
