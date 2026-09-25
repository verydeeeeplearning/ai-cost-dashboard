import { validateDemandProfile, type WorkloadDemandProfile } from '@/domain/entities/workload'
import { requireBetween, requireNonNegative, requirePositive } from '@/domain/shared/input-guards'
import { Decimal } from '@/domain/value-objects/decimal'
import { createEvidence, evidenceInput, type Evidence } from '@/domain/value-objects/evidence'
import {
  scaleTokenVolume,
  tokenVolume,
  type TokenVolume,
} from '@/domain/value-objects/token-volume'
import { FORMULA_IDS } from './formula-ids'

export interface DemandInput extends WorkloadDemandProfile {
  readonly employees: Decimal
  /** 전체 직원 중 이 업무를 사용하는 비율이다. 업무 간 합계는 제한하지 않는다. */
  readonly participationRate: Decimal
  readonly months: Decimal
}

export interface DemandResult {
  readonly users: Decimal
  readonly monthly: TokenVolume
  readonly period: TokenVolume
  readonly evidence: Evidence
}

/**
 * 월 토큰 = 직원 수 × 참여율 × 일 요청 수 × 배수 × 월 사용일 × 요청당 토큰이다.
 * 기간 토큰은 월 토큰에 개월 수를 곱한다.
 */
export function calculateDemand(input: DemandInput): DemandResult {
  requireNonNegative(input.employees, 'employees')
  requireBetween(input.participationRate, Decimal.ZERO, Decimal.ONE, 'participationRate')
  validateDemandProfile(input)
  requirePositive(input.months, 'months')

  const users = input.employees.times(input.participationRate)
  const requestsPerMonth = users
    .times(input.requestsPerUserPerDay)
    .times(input.multiplier)
    .times(input.workingDaysPerMonth)
  const monthly = tokenVolume(
    requestsPerMonth.times(input.inputTokensPerRequest),
    requestsPerMonth.times(input.outputTokensPerRequest),
  )
  const result: DemandResult = {
    users,
    monthly,
    period: scaleTokenVolume(monthly, input.months),
    evidence: createEvidence(FORMULA_IDS.periodDemand, [
      evidenceInput('employees', input.employees, 'persons'),
      evidenceInput('participationRate', input.participationRate, 'ratio'),
      evidenceInput('requestsPerUserPerDay', input.requestsPerUserPerDay, 'requests/user/day'),
      evidenceInput('inputTokensPerRequest', input.inputTokensPerRequest, 'tokens/request'),
      evidenceInput('outputTokensPerRequest', input.outputTokensPerRequest, 'tokens/request'),
      evidenceInput('multiplier', input.multiplier, 'factor'),
      evidenceInput('workingDaysPerMonth', input.workingDaysPerMonth, 'days/month'),
      evidenceInput('months', input.months, 'months'),
    ]),
  }
  return Object.freeze(result)
}
