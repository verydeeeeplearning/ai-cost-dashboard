import {
  requireBetween,
  requireIdentifier,
  requireNonNegative,
  requireOneOf,
  requirePositive,
  requireText,
} from '@/domain/shared/input-guards'
import { Decimal } from '@/domain/value-objects/decimal'
import { parseQualityTier, type QualityTier } from '@/domain/value-objects/quality-tier'
import { createResponseTarget, type ResponseTarget } from '@/domain/value-objects/response-target'
import { MAX_DAYS_PER_MONTH } from '@/domain/value-objects/units'

/** any는 모든 배포 방식을 허용하고, self_managed_only는 자체 관리 환경만 허용한다. */
export const DATA_REQUIREMENTS = Object.freeze(['any', 'self_managed_only'] as const)

export type DataRequirement = (typeof DATA_REQUIREMENTS)[number]

/**
 * 업무의 사용 방식이다. interactive는 사람이 채팅 화면에서 직접 사용하는 업무이고, automated는 시스템이 API로
 * 실행하는 업무다. 좌석형 구독은 사람이 직접 사용하는 업무에만 적용한다.
 */
export const USAGE_MODES = Object.freeze(['interactive', 'automated'] as const)

export type UsageMode = (typeof USAGE_MODES)[number]

/** 사용자 1명 기준의 업무 사용량 가정이다. */
export interface WorkloadDemandProfile {
  readonly requestsPerUserPerDay: Decimal
  readonly inputTokensPerRequest: Decimal
  readonly outputTokensPerRequest: Decimal
  /** 요청당 토큰에 포함되지 않은 반복 작업과 재시도를 반영하는 배수다. */
  readonly multiplier: Decimal
  readonly workingDaysPerMonth: Decimal
}

/** 수요 가정의 항목이다. 화면과 입력 검증이 같은 목록을 사용한다. */
export const DEMAND_PROFILE_FIELDS = Object.freeze([
  'requestsPerUserPerDay',
  'inputTokensPerRequest',
  'outputTokensPerRequest',
  'multiplier',
  'workingDaysPerMonth',
] as const satisfies readonly (keyof WorkloadDemandProfile)[])
export type DemandProfileField = (typeof DEMAND_PROFILE_FIELDS)[number]

export interface Workload {
  readonly id: string
  readonly name: string
  readonly requiredTier: QualityTier
  readonly dataRequirement: DataRequirement
  readonly usageMode: UsageMode
  readonly demandProfile: WorkloadDemandProfile
  /** 응답 속도 목표다. 없으면 응답 속도 조건을 확인하지 않는다. */
  readonly responseTarget?: ResponseTarget
}

export function createWorkload(props: Workload): Workload {
  requireIdentifier(props.id, 'id')
  requireText(props.name, 'name')
  const requiredTier = parseQualityTier(props.requiredTier)
  requireOneOf(props.dataRequirement, DATA_REQUIREMENTS, 'dataRequirement')
  requireOneOf(props.usageMode, USAGE_MODES, 'usageMode')
  validateDemandProfile(props.demandProfile)
  const { responseTarget } = props
  const workload: Workload = {
    ...props,
    requiredTier,
    demandProfile: Object.freeze({ ...props.demandProfile }),
    // 응답 속도는 출력 토큰 수와 완료 시간으로 다시 계산해 두 값과 어긋나지 않게 한다.
    ...(responseTarget === undefined
      ? {}
      : { responseTarget: createResponseTarget(responseTarget) }),
  }
  return Object.freeze(workload)
}

export function validateDemandProfile(profile: WorkloadDemandProfile): void {
  requireNonNegative(profile.requestsPerUserPerDay, 'requestsPerUserPerDay')
  requireNonNegative(profile.inputTokensPerRequest, 'inputTokensPerRequest')
  requireNonNegative(profile.outputTokensPerRequest, 'outputTokensPerRequest')
  requirePositive(profile.multiplier, 'multiplier')
  requireBetween(
    profile.workingDaysPerMonth,
    Decimal.ZERO,
    MAX_DAYS_PER_MONTH,
    'workingDaysPerMonth',
  )
}
