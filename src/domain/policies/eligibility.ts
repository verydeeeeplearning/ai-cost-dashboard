import type { DataEnvironment, DeploymentOption } from '@/domain/entities/deployment-option'
import type { DataRequirement, Workload } from '@/domain/entities/workload'
import { ELIGIBILITY_VIOLATION_CODES } from '@/domain/shared/reason-codes'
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

export type EligibilityViolation = TierViolation | DataConstraintViolation

export type Eligibility =
  | { readonly eligible: true }
  | { readonly eligible: false; readonly violations: readonly EligibilityViolation[] }

/** 업무의 데이터 처리 조건이 요구하는 처리 환경이다. 조건이 없으면 값이 없다. */
const REQUIRED_ENVIRONMENT: Readonly<Record<DataRequirement, DataEnvironment | undefined>> =
  Object.freeze({ any: undefined, self_managed_only: 'self_managed' })

/**
 * 배포 방식이 업무 조건을 충족하는지 판단한다. 요구 품질 등급 이상이어야 하고, 데이터 처리 조건이
 * 요구하는 처리 환경이어야 한다. 조건을 여러 개 위반하면 위반 사유를 모두 반환한다.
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
  if (violations.length === 0) {
    return Object.freeze({ eligible: true })
  }
  return Object.freeze({
    eligible: false,
    violations: Object.freeze(violations.map((violation) => Object.freeze(violation))),
  })
}
