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

export interface AllocationWeight {
  readonly key: string
  readonly tokens: Decimal
}

export interface CostAllocation {
  readonly key: string
  readonly tokens: Decimal
  /** 전체 토큰 대비 비중이다. 전체 토큰이 0이면 값이 없다. */
  readonly share?: Decimal
  readonly cost: CostValue
}

export interface SharedCostAllocation {
  /** 배분 전 총액이다. 업무 수와 관계없이 한 번만 계산한다. */
  readonly total: CostValue
  readonly allocations: readonly CostAllocation[]
  readonly evidence: Evidence
}

/**
 * 공유 인프라 비용을 화면 표시용으로 업무별 토큰 비중에 따라 배분한다.
 * 배분 합계는 배분 전 총액과 같다. 따라서 반올림 차이는 토큰 비중이 가장 큰 업무에 더한다.
 */
export function allocateSharedCost(
  total: CostValue,
  weights: readonly AllocationWeight[],
): SharedCostAllocation {
  for (const weight of weights) {
    requireNonNegative(weight.tokens, 'tokens')
  }
  const totalTokens = weights.reduce((sum, weight) => sum.plus(weight.tokens), Decimal.ZERO)
  const costFor = costAllocator(total, weights, totalTokens)
  const allocations = weights.map((weight, index) => {
    const allocation: CostAllocation = {
      key: weight.key,
      tokens: weight.tokens,
      ...(totalTokens.isZero() ? {} : { share: weight.tokens.dividedBy(totalTokens) }),
      cost: costFor(weight, index),
    }
    return Object.freeze(allocation)
  })
  const result: SharedCostAllocation = {
    total,
    allocations: Object.freeze(allocations),
    evidence: createEvidence(
      FORMULA_IDS.sharedAllocation,
      [
        costEvidenceInput('total', total),
        ...weights.map((weight) => evidenceInput(`tokens:${weight.key}`, weight.tokens, 'tokens')),
      ],
      [{ code: ASSUMPTION_CODES.allocationBasis, value: 'token_share' }],
    ),
  }
  return Object.freeze(result)
}

function costAllocator(
  total: CostValue,
  weights: readonly AllocationWeight[],
  totalTokens: Decimal,
): (weight: AllocationWeight, index: number) => CostValue {
  if (totalTokens.isZero()) {
    return () => notApplicableCost(REASON_CODES.zeroAllocationWeight)
  }
  switch (total.status) {
    case 'unknown':
      return () => unknownCost(total.reasonCode, total.missingFields)
    case 'not_applicable':
      return () => total
    case 'calculated': {
      const amountOf = (weight: AllocationWeight) =>
        total.value.times(weight.tokens).dividedBy(totalTokens)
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
  let largestTokens = Decimal.ZERO
  weights.forEach((weight, index) => {
    if (weight.tokens.compare(largestTokens) > 0) {
      largestIndex = index
      largestTokens = weight.tokens
    }
  })
  return largestIndex
}
