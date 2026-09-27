import { requireNonNegative } from '@/domain/shared/input-guards'
import { REASON_CODES } from '@/domain/shared/reason-codes'
import {
  calculatedCost,
  notApplicableCost,
  unknownCost,
  type CostValue,
} from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  costEvidenceInput,
  createEvidence,
  evidenceInput,
  type Evidence,
} from '@/domain/value-objects/evidence'
import { ASSUMPTION_CODES, FORMULA_IDS } from './formula-ids'

/** 공유 비용의 배분 기준이다. token_share는 월 토큰 비중, user_share는 사용자 수 비중이다. */
export type AllocationBasis = 'token_share' | 'user_share'

export interface AllocationWeight {
  readonly key: string
  /** 배분 기준 값이다. 토큰 비중이면 월 토큰이고, 사용자 수 비중이면 사용자 수다. */
  readonly weight: Decimal
}

export interface CostAllocation {
  readonly key: string
  readonly weight: Decimal
  /** 전체 배분 기준 값 대비 비중이다. 전체 값이 0이면 값이 없다. */
  readonly share?: Decimal
  readonly cost: CostValue
}

/** 배분 기준별 산식 ID와 근거 입력값의 이름, 단위다. */
const BASIS_EVIDENCE: Readonly<
  Record<AllocationBasis, { formulaId: string; name: string; unit: string }>
> = Object.freeze({
  token_share: { formulaId: FORMULA_IDS.sharedAllocation, name: 'tokens', unit: 'tokens' },
  user_share: { formulaId: FORMULA_IDS.sharedUserAllocation, name: 'users', unit: 'persons' },
})

/** 근거에 기록하는 배분 규칙의 산식 ID와 배분 기준 값이다. */
export interface AllocationRule {
  readonly formulaId: string
  readonly basis: string
}

/**
 * 대안을 선택한 업무가 하나이고 그 업무의 배분 기준 값이 0일 때 근거에 기록하는 산식 ID와 배분 기준 값이다. 비중으로
 * 나누면 0 ÷ 0이 되므로, 토큰 비중 배분은 토큰이 없는 업무의 규칙을, 사용자 수 비중 배분은 사용자가 없는 업무의
 * 규칙을 기록한다.
 */
export const SOLE_WORKLOAD_ALLOCATION: Readonly<Record<AllocationBasis, AllocationRule>> =
  Object.freeze({
    token_share: Object.freeze({
      formulaId: FORMULA_IDS.soleWorkloadAllocation,
      basis: 'sole_workload',
    }),
    user_share: Object.freeze({
      formulaId: FORMULA_IDS.soleSeatWorkloadAllocation,
      basis: 'sole_workload_without_users',
    }),
  })

/**
 * 대안을 선택한 업무가 여럿이고 모든 업무의 배분 기준 값이 0일 때 근거에 기록하는 산식 ID와 배분 기준 값이다. 비중으로
 * 나누면 0 ÷ 0이 되므로, 대안 비용을 업무 수로 똑같이 나눈 규칙을 배분 기준별로 기록한다.
 */
export const EQUAL_WORKLOAD_ALLOCATION: Readonly<Record<AllocationBasis, AllocationRule>> =
  Object.freeze({
    token_share: Object.freeze({
      formulaId: FORMULA_IDS.equalWorkloadAllocation,
      basis: 'equal_workloads',
    }),
    user_share: Object.freeze({
      formulaId: FORMULA_IDS.equalSeatWorkloadAllocation,
      basis: 'equal_workloads_without_users',
    }),
  })

export interface SharedCostAllocation {
  /** 배분 전 총액이다. 업무 수와 관계없이 한 번만 계산한다. */
  readonly total: CostValue
  readonly allocations: readonly CostAllocation[]
  readonly evidence: Evidence
}

/**
 * 공유 인프라 비용을 업무별 비중에 따라 배분한다. 기본 배분 기준은 월 토큰 비중이다. 배분액은 업무 금액을 계산할 때
 * 사용하고, 대안 합계에는 사용하지 않는다. 또한 배분 합계가 배분 전 총액과 같도록, 반올림 차이는 비중이 가장 큰 업무에
 * 더한다.
 *
 * 배분 기준 값의 합계가 0이면 비중을 계산할 수 없다. 이때 대안을 선택한 업무가 하나이면, 공유 비용을 발생시킨 업무가
 * 하나뿐이므로, 총액 전체를 대안을 선택한 업무에 배분한다. 반면 대안을 선택한 업무가 여럿이면, 비용을 나눌 사용량이
 * 없으므로, 총액을 업무 수로 똑같이 나누고, 반올림 차이는 첫 업무에 더한다. 대안을 선택한 업무가 하나이든 여럿이든,
 * 근거에 적용한 규칙의 산식 ID와 배분 기준을 기록한다. 또한 총액이 적용 불가이면, 배분할 비용이 없으므로, 단독 업무
 * 규칙과 균등 배분 규칙을 적용하지 않는다.
 *
 * 총액이 미산정이면, 비중 배분과 균등 배분은 산정한 부분 금액을 업무별로 나누지 않고, 미산정 사유만 전달한다. 반면
 * 단독 업무 규칙은 총액 전체를 한 업무에 배분하므로, 산정한 부분 금액을 포함한 총액을 그대로 전달한다.
 */
export function allocateSharedCost(
  total: CostValue,
  weights: readonly AllocationWeight[],
  basis: AllocationBasis = 'token_share',
): SharedCostAllocation {
  const { name, unit } = BASIS_EVIDENCE[basis]
  for (const weight of weights) {
    requireNonNegative(weight.weight, name)
  }
  const totalWeight = weights.reduce((sum, weight) => sum.plus(weight.weight), Decimal.ZERO)
  const { rule, costFor } = allocationRuleOf(total, weights, totalWeight, basis)
  const allocations = weights.map((weight, index) => {
    const allocation: CostAllocation = {
      key: weight.key,
      weight: weight.weight,
      ...(totalWeight.isZero() ? {} : { share: weight.weight.dividedBy(totalWeight) }),
      cost: costFor(weight, index),
    }
    return Object.freeze(allocation)
  })
  const result: SharedCostAllocation = {
    total,
    allocations: Object.freeze(allocations),
    evidence: createEvidence(
      rule.formulaId,
      [
        costEvidenceInput('total', total),
        ...weights.map((weight) => evidenceInput(`${name}:${weight.key}`, weight.weight, unit)),
      ],
      [{ code: ASSUMPTION_CODES.allocationBasis, value: rule.basis }],
    ),
  }
  return Object.freeze(result)
}

/**
 * 배분 규칙과 업무별 금액의 계산 함수를 정한다. 배분 기준 값의 합계가 0이고 총액이 적용 불가가 아니면, 업무가 하나일
 * 때는 총액 전체를, 여럿일 때는 모든 업무의 배분 기준 값을 1로 바꿔 업무 수로 똑같이 나눈 금액을 배분한다.
 */
function allocationRuleOf(
  total: CostValue,
  weights: readonly AllocationWeight[],
  totalWeight: Decimal,
  basis: AllocationBasis,
): {
  readonly rule: AllocationRule
  readonly costFor: (weight: AllocationWeight, index: number) => CostValue
} {
  if (!totalWeight.isZero() || total.status === 'not_applicable') {
    return {
      rule: { formulaId: BASIS_EVIDENCE[basis].formulaId, basis },
      costFor: costAllocator(total, weights, totalWeight),
    }
  }
  if (weights.length === 1) {
    return { rule: SOLE_WORKLOAD_ALLOCATION[basis], costFor: () => total }
  }
  return {
    rule: EQUAL_WORKLOAD_ALLOCATION[basis],
    costFor: costAllocator(total, weights, Decimal.fromInteger(weights.length), () => Decimal.ONE),
  }
}

/**
 * 업무별 금액을 계산하는 함수를 만든다. 금액은 총액 × 업무의 배분 값 ÷ 배분 값의 합계이고, 배분 값은 weightOf로
 * 정한다. 기본 배분 값은 업무의 배분 기준 값이다.
 */
function costAllocator(
  total: CostValue,
  weights: readonly AllocationWeight[],
  totalWeight: Decimal,
  weightOf: (weight: AllocationWeight) => Decimal = ({ weight }) => weight,
): (weight: AllocationWeight, index: number) => CostValue {
  if (totalWeight.isZero()) {
    return () => notApplicableCost(REASON_CODES.zeroAllocationWeight)
  }
  switch (total.status) {
    case 'unknown':
      return () => unknownCost(total.reasonCode, total.missingFields)
    case 'not_applicable':
      return () => total
    case 'calculated': {
      const amountOf = (weight: AllocationWeight) =>
        total.value.times(weightOf(weight)).dividedBy(totalWeight)
      const residual = weights.reduce(
        (remaining, weight) => remaining.minus(amountOf(weight)),
        total.value,
      )
      const largestIndex = indexOfLargestWeight(weights)
      return (weight, index) =>
        calculatedCost(index === largestIndex ? amountOf(weight).plus(residual) : amountOf(weight))
    }
  }
}

function indexOfLargestWeight(weights: readonly AllocationWeight[]): number {
  let largestIndex = 0
  let largestWeight = Decimal.ZERO
  weights.forEach((weight, index) => {
    if (weight.weight.compare(largestWeight) > 0) {
      largestIndex = index
      largestWeight = weight.weight
    }
  })
  return largestIndex
}
