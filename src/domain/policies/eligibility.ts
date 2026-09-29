import {
  maxResponseSpeedOf,
  workloadCurveOf,
  type DataEnvironment,
  type DeploymentOption,
} from '@/domain/entities/deployment-option'
import type { DataRequirement, UsageMode, Workload } from '@/domain/entities/workload'
import {
  ELIGIBILITY_VIOLATION_CODES,
  UNCONFIRMED_CONDITION_CODES,
} from '@/domain/shared/reason-codes'
import type { Decimal } from '@/domain/value-objects/decimal'
import { meetsQualityTier, type QualityTier } from '@/domain/value-objects/quality-tier'

export interface TierViolation {
  readonly code: typeof ELIGIBILITY_VIOLATION_CODES.tierInsufficient
  readonly required: QualityTier
  readonly offered: QualityTier
}

export interface DataConstraintViolation {
  readonly code: typeof ELIGIBILITY_VIOLATION_CODES.dataConstraint
  readonly required: DataEnvironment
  readonly offered: DataEnvironment
}

export interface ResponseSpeedViolation {
  readonly code: typeof ELIGIBILITY_VIOLATION_CODES.responseSpeedInsufficient
  /** 목표 응답 속도(사용자당 초당 토큰)다. */
  readonly required: Decimal
  /** 대안이 제공할 수 있는 최대 응답 속도다. */
  readonly offered: Decimal
}

/** 좌석형 대안은 사람이 직접 사용하는 업무에만 적용한다. */
export interface UsageModeViolation {
  readonly code: typeof ELIGIBILITY_VIOLATION_CODES.usageModeUnsupported
  /** 업무의 사용 방식이다. */
  readonly required: UsageMode
  /** 대안이 지원하는 사용 방식이다. */
  readonly offered: UsageMode
}

/** 업무별 측정 곡선이 있는 대안(하드웨어 대안)은 곡선을 적용한 업무에만 사용한다. 다른 업무는 처리량 근거가 없다. */
export interface WorkloadCurveViolation {
  readonly code: typeof ELIGIBILITY_VIOLATION_CODES.workloadCurveMissing
  /** 곡선이 필요한 업무 ID다. */
  readonly required: string
  /** 대안에 곡선을 적용한 업무 ID다. 쉼표로 구분한다. */
  readonly offered: string
}

export type EligibilityViolation =
  | TierViolation
  | DataConstraintViolation
  | ResponseSpeedViolation
  | UsageModeViolation
  | WorkloadCurveViolation

/** 응답 속도 목표가 있지만 대안의 응답 속도 자료가 없어 목표 충족 여부를 확인하지 못했다. */
export interface ResponseSpeedUnconfirmed {
  readonly code: typeof UNCONFIRMED_CONDITION_CODES.responseSpeed
  /** 목표 응답 속도(사용자당 초당 토큰)다. */
  readonly required: Decimal
}

/**
 * 좌석형 대안의 요금제 사용량 한도 안에서 업무 사용량을 처리할 수 있는지 확인하지 못했다. 좌석 비용은 한도를 넘는
 * 사용량의 비용을 포함하지 않으므로 실제 비용보다 낮을 수 있다.
 */
export interface SeatUsageLimitUnconfirmed {
  readonly code: typeof UNCONFIRMED_CONDITION_CODES.seatUsageLimit
}

/** 근거가 없어 충족 여부를 확인하지 못한 업무 조건이다. 배포 방식을 차단하지 않고 확인 필요로 표시한다. */
export type UnconfirmedCondition = ResponseSpeedUnconfirmed | SeatUsageLimitUnconfirmed

/** 조건을 충족하면 선택할 수 있다. 확인하지 못한 조건이 있으면 unconfirmed에 담는다. */
export type Eligibility =
  | { readonly eligible: true; readonly unconfirmed?: readonly UnconfirmedCondition[] }
  | { readonly eligible: false; readonly violations: readonly EligibilityViolation[] }

/** 업무의 데이터 처리 조건이 요구하는 처리 환경이다. 조건이 없으면 값이 없다. */
const REQUIRED_ENVIRONMENT: Readonly<Record<DataRequirement, DataEnvironment | undefined>> =
  Object.freeze({ any: undefined, self_managed_only: 'self_managed' })

/** 좌석형 대안이 지원하는 사용 방식이다. */
const SEAT_USAGE_MODE: UsageMode = 'interactive'

/**
 * 배포 방식이 업무 조건을 충족하는지 판단한다. 요구 품질 등급 이상이어야 하고, 데이터 처리 조건이
 * 요구하는 처리 환경이어야 한다. 또한 응답 속도 목표가 있으면 대안의 최대 응답 속도가 목표 이상이어야 하고,
 * 좌석형 대안은 사람이 직접 사용하는 업무에만, 하드웨어 대안은 측정 곡선을 적용한 업무에만 적용한다.
 * 조건을 여러 개 위반하면 위반 사유를 모두 반환한다. 반면 대안의 응답 속도 근거가 없으면 차단하지 않고
 * 확인 필요로 반환한다. 또한 좌석형 대안은 요금제 사용량 한도 안에서 업무를 처리할 수 있는지 확인할 근거가 없으므로
 * 사용량 한도를 확인 필요로 반환한다.
 */
export function evaluateEligibility(workload: Workload, option: DeploymentOption): Eligibility {
  const violations: EligibilityViolation[] = []
  if (!meetsQualityTier(option.qualityTier, workload.requiredTier)) {
    violations.push({
      code: ELIGIBILITY_VIOLATION_CODES.tierInsufficient,
      required: workload.requiredTier,
      offered: option.qualityTier,
    })
  }
  const requiredEnvironment = REQUIRED_ENVIRONMENT[workload.dataRequirement]
  if (requiredEnvironment !== undefined && option.dataEnvironment !== requiredEnvironment) {
    violations.push({
      code: ELIGIBILITY_VIOLATION_CODES.dataConstraint,
      required: requiredEnvironment,
      offered: option.dataEnvironment,
    })
  }
  const target = workload.responseTarget
  const offered = target === undefined ? undefined : maxResponseSpeedOf(option, workload.id)
  if (target !== undefined && offered !== undefined && offered.compare(target.interactivity) < 0) {
    violations.push({
      code: ELIGIBILITY_VIOLATION_CODES.responseSpeedInsufficient,
      required: target.interactivity,
      offered,
    })
  }
  if (option.kind === 'seat' && workload.usageMode !== SEAT_USAGE_MODE) {
    violations.push({
      code: ELIGIBILITY_VIOLATION_CODES.usageModeUnsupported,
      required: workload.usageMode,
      offered: SEAT_USAGE_MODE,
    })
  }
  const measured = option.kind === 'gpu' ? option.capacity.measured : undefined
  if (measured !== undefined && workloadCurveOf(measured, workload.id) === undefined) {
    violations.push({
      code: ELIGIBILITY_VIOLATION_CODES.workloadCurveMissing,
      required: workload.id,
      offered: Object.keys(measured.workloads).join(','),
    })
  }
  if (violations.length > 0) {
    return Object.freeze({
      eligible: false,
      violations: Object.freeze(violations.map((violation) => Object.freeze(violation))),
    })
  }
  const unconfirmed: UnconfirmedCondition[] = [
    ...(target !== undefined && offered === undefined
      ? [{ code: UNCONFIRMED_CONDITION_CODES.responseSpeed, required: target.interactivity }]
      : []),
    ...(option.kind === 'seat' ? [{ code: UNCONFIRMED_CONDITION_CODES.seatUsageLimit }] : []),
  ]
  return unconfirmed.length === 0
    ? Object.freeze({ eligible: true })
    : Object.freeze({
        eligible: true,
        unconfirmed: Object.freeze(unconfirmed.map((condition) => Object.freeze(condition))),
      })
}
