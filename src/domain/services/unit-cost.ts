import { requireNonNegative, requirePositive } from '@/domain/shared/input-guards'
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
  type CostCalculation,
} from '@/domain/value-objects/evidence'
import { FORMULA_IDS } from './formula-ids'

/** 기간 하나의 사용자 수와 개월 수다. */
export interface UserMonths {
  readonly users: Decimal
  readonly months: Decimal
}

/**
 * 인당 비용 = 총비용 ÷ 사용자 수다. 사용자가 0명이면 인당 비용은 적용 불가다.
 * 총비용이 미산정이면 부분합을 인당 금액으로 표시하지 않는다.
 */
export function calculateCostPerUser(total: CostValue, users: Decimal): CostCalculation {
  requireNonNegative(users, 'users')
  const result: CostCalculation = {
    cost: unitCost(total, users, REASON_CODES.zeroUsers),
    evidence: createEvidence(FORMULA_IDS.costPerUser, [
      costEvidenceInput('total', total),
      evidenceInput('users', users, 'users'),
    ]),
  }
  return Object.freeze(result)
}

/**
 * 사용자 1인당 월 비용 = 비용 ÷ 사용자·월이다. 사용자·월은 기간마다 사용자 수 × 개월 수를 더한 값이므로,
 * 기간이 하나이면 비용 ÷ 사용자 수 ÷ 개월 수와 같다. 사용자·월이 0이면 적용 불가다.
 */
export function calculateMonthlyCostPerUser(
  total: CostValue,
  periods: readonly UserMonths[],
): CostCalculation {
  const userMonths = periods.reduce((sum, { users, months }) => {
    requireNonNegative(users, 'users')
    requirePositive(months, 'months')
    return sum.plus(users.times(months))
  }, Decimal.ZERO)
  const result: CostCalculation = {
    cost: unitCost(total, userMonths, REASON_CODES.zeroUsers),
    evidence: createEvidence(FORMULA_IDS.monthlyCostPerUser, [
      costEvidenceInput('total', total),
      evidenceInput('userMonths', userMonths, 'user-months'),
    ]),
  }
  return Object.freeze(result)
}

/** 요청 1건당 비용 = 비용 ÷ 요청 수다. 요청이 0건이면 적용 불가다. */
export function calculateCostPerRequest(total: CostValue, requests: Decimal): CostCalculation {
  requireNonNegative(requests, 'requests')
  const result: CostCalculation = {
    cost: unitCost(total, requests, REASON_CODES.zeroRequests),
    evidence: createEvidence(FORMULA_IDS.costPerRequest, [
      costEvidenceInput('total', total),
      evidenceInput('requests', requests, 'requests'),
    ]),
  }
  return Object.freeze(result)
}

/** 비용을 단위 수로 나눈다. 미산정 비용의 부분합은 단위 비용으로 나누지 않는다. */
function unitCost(total: CostValue, units: Decimal, zeroReason: string): CostValue {
  if (units.isZero()) {
    return notApplicableCost(zeroReason)
  }
  switch (total.status) {
    case 'calculated':
      return calculatedCost(total.value.dividedBy(units))
    case 'unknown':
      return unknownCost(total.reasonCode, total.missingFields)
    case 'not_applicable':
      return total
  }
}
