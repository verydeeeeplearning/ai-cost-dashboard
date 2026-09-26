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

interface DemandInputBase extends WorkloadDemandProfile {
  readonly months: Decimal
  /** 입력값의 원본 위치다. 근거의 입력값에 기록한다. */
  readonly sourceRefs?: Readonly<Partial<Record<DemandField, string>>>
}

/** 사용자 수를 직원 수 × 참여율로 계산하는 수요 입력이다. */
export interface ParticipationDemandInput extends DemandInputBase {
  readonly employees: Decimal
  /** 전체 직원 중 이 업무를 사용하는 비율이다. 업무 간 합계는 제한하지 않는다. */
  readonly participationRate: Decimal
}

/** 업무별 사용자 수를 그대로 사용하는 수요 입력이다. */
export interface UserCountDemandInput extends DemandInputBase {
  readonly users: Decimal
}

export type DemandInput = ParticipationDemandInput | UserCountDemandInput

export type DemandField = Exclude<
  keyof ParticipationDemandInput | keyof UserCountDemandInput,
  'sourceRefs'
>

export interface DemandResult {
  readonly users: Decimal
  /** 월 요청 수 = 사용자 수 × 1인당 일 요청 수 × 배수 × 월 근무일이다. */
  readonly monthlyRequests: Decimal
  /** 기간 요청 수 = 월 요청 수 × 개월 수다. */
  readonly periodRequests: Decimal
  readonly monthly: TokenVolume
  readonly period: TokenVolume
  readonly evidence: Evidence
}

/**
 * 월 토큰 = 사용자 수 × 일 요청 수 × 배수 × 월 근무일 × 요청당 토큰이다. 사용자 수는 직원 수 × 참여율이거나
 * 업무별 사용자 수다. 기간 토큰은 월 토큰에 개월 수를 곱한다.
 */
export function calculateDemand(input: DemandInput): DemandResult {
  const audience = audienceOf(input)
  validateDemandProfile(input)
  requirePositive(input.months, 'months')

  const sourced = (field: DemandField, value: Decimal, unit: string) =>
    evidenceInput(field, value, unit, input.sourceRefs?.[field])
  const { users } = audience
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
    evidence: createEvidence(audience.formulaId, [
      ...audience.inputs.map(([field, value, unit]) => sourced(field, value, unit)),
      sourced('requestsPerUserPerDay', input.requestsPerUserPerDay, 'requests/user/day'),
      sourced('inputTokensPerRequest', input.inputTokensPerRequest, 'tokens/request'),
      sourced('outputTokensPerRequest', input.outputTokensPerRequest, 'tokens/request'),
      sourced('multiplier', input.multiplier, 'factor'),
      sourced('workingDaysPerMonth', input.workingDaysPerMonth, 'days/month'),
      sourced('months', input.months, 'months'),
    ]),
  }
  return Object.freeze(result)
}

interface Audience {
  readonly users: Decimal
  readonly formulaId: string
  /** 근거에 기록할 사용자 수 입력값이다. 항목, 값, 단위 순서다. */
  readonly inputs: readonly (readonly [DemandField, Decimal, string])[]
}

/** 사용자 수와 그 산식을 정한다. 업무별 사용자 수가 있으면 그 값을, 없으면 직원 수 × 참여율을 사용한다. */
function audienceOf(input: DemandInput): Audience {
  if ('users' in input) {
    requireNonNegative(input.users, 'users')
    return {
      users: input.users,
      formulaId: FORMULA_IDS.periodDemandByUsers,
      inputs: [['users', input.users, 'persons']],
    }
  }
  requireNonNegative(input.employees, 'employees')
  requireBetween(input.participationRate, Decimal.ZERO, Decimal.ONE, 'participationRate')
  return {
    users: input.employees.times(input.participationRate),
    formulaId: FORMULA_IDS.periodDemand,
    inputs: [
      ['employees', input.employees, 'persons'],
      ['participationRate', input.participationRate, 'ratio'],
    ],
  }
}
