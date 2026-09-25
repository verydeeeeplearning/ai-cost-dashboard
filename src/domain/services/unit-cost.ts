import { requireNonNegative } from '@/domain/shared/input-guards'
import { REASON_CODES } from '@/domain/shared/reason-codes'
import {
  calculatedCost,
  notApplicableCost,
  unknownCost,
  type CostValue,
} from '@/domain/value-objects/cost-value'
import type { Decimal } from '@/domain/value-objects/decimal'
import {
  costEvidenceInput,
  createEvidence,
  evidenceInput,
  type CostCalculation,
} from '@/domain/value-objects/evidence'
import { FORMULA_IDS } from './formula-ids'

/**
 * 인당 비용 = 총비용 ÷ 사용자 수다. 사용자가 0명이면 인당 비용은 적용 불가다.
 * 총비용이 미산정이면 부분합을 인당 금액으로 표시하지 않는다.
 */
export function calculateCostPerUser(total: CostValue, users: Decimal): CostCalculation {
  requireNonNegative(users, 'users')
  const result: CostCalculation = {
    cost: perUserCost(total, users),
    evidence: createEvidence(FORMULA_IDS.costPerUser, [
      costEvidenceInput('total', total),
      evidenceInput('users', users, 'users'),
    ]),
  }
  return Object.freeze(result)
}

function perUserCost(total: CostValue, users: Decimal): CostValue {
  if (users.isZero()) {
    return notApplicableCost(REASON_CODES.zeroUsers)
  }
  switch (total.status) {
    case 'calculated':
      return calculatedCost(total.value.dividedBy(users))
    case 'unknown':
      return unknownCost(total.reasonCode, total.missingFields)
    case 'not_applicable':
      return total
  }
}
