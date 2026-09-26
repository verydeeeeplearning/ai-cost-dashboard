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

export interface SharedCostAllocation {
  /** 배분 전 총액이다. 업무 수와 관계없이 한 번만 계산한다. */
  readonly total: CostValue
  readonly allocations: readonly CostAllocation[]
  readonly evidence: Evidence
}

/**
 * 공유 인프라 비용을 화면 표시용으로 업무별 비중에 따라 배분한다. 기본 배분 기준은 월 토큰 비중이다.
 * 배분 합계는 배분 전 총액과 같다. 따라서 반올림 차이는 비중이 가장 큰 업무에 더한다.
 */
export function allocateSharedCost(
  total: CostValue,
  weights: readonly AllocationWeight[],
  basis: AllocationBasis = 'token_share',
): SharedCostAllocation {
  const { formulaId, name, unit } = BASIS_EVIDENCE[basis]
  for (const weight of weights) {
    requireNonNegative(weight.weight, name)
  }
  const totalWeight = weights.reduce((sum, weight) => sum.plus(weight.weight), Decimal.ZERO)
  const costFor = costAllocator(total, weights, totalWeight)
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
      formulaId,
      [
        costEvidenceInput('total', total),
        ...weights.map((weight) => evidenceInput(`${name}:${weight.key}`, weight.weight, unit)),
      ],
      [{ code: ASSUMPTION_CODES.allocationBasis, value: basis }],
    ),
  }
  return Object.freeze(result)
}

function costAllocator(
  total: CostValue,
  weights: readonly AllocationWeight[],
  totalWeight: Decimal,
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
        total.value.times(weight.weight).dividedBy(totalWeight)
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
