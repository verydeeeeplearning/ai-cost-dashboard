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
  /** 입력값의 원본 위치다. 근거의 입력값에 기록한다. */
  readonly sourceRefs?: Readonly<Partial<Record<DemandField, string>>>
}

export type DemandField = Exclude<keyof DemandInput, 'sourceRefs'>

export interface DemandResult {
  readonly users: Decimal
  /** 월 요청 수 = 사용자 수 × 1인당 일 요청 수 × 배수 × 월 사용일이다. */
  readonly monthlyRequests: Decimal
  /** 기간 요청 수 = 월 요청 수 × 개월 수다. */
  readonly periodRequests: Decimal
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

  const sourced = (field: DemandField, unit: string) =>
    evidenceInput(field, input[field], unit, input.sourceRefs?.[field])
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
    monthlyRequests: requestsPerMonth,
    periodRequests: requestsPerMonth.times(input.months),
    monthly,
    period: scaleTokenVolume(monthly, input.months),
    evidence: createEvidence(FORMULA_IDS.periodDemand, [
      sourced('employees', 'persons'),
      sourced('participationRate', 'ratio'),
      sourced('requestsPerUserPerDay', 'requests/user/day'),
      sourced('inputTokensPerRequest', 'tokens/request'),
      sourced('outputTokensPerRequest', 'tokens/request'),
      sourced('multiplier', 'factor'),
      sourced('workingDaysPerMonth', 'days/month'),
      sourced('months', 'months'),
    ]),
  }
  return Object.freeze(result)
}
