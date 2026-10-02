import {
  DECISION_GATE_REASON_CODES,
  type DecisionGateReasonCode,
} from '@/domain/shared/reason-codes'
import type { CostValue } from '@/domain/value-objects/cost-value'
import type { Comparability } from './comparability'

/** 결론 표시 조건 점검에 사용하는 선택 값이다. subjectId는 업무 ID나 대안 ID다. */
export interface SubjectCost {
  readonly subjectId: string
  readonly cost: CostValue
}

export interface DecisionGateInput {
  readonly selectedCosts: readonly SubjectCost[]
  readonly comparability: Comparability
  /** 품질 조건을 설정하지 않은 업무의 ID다. */
  readonly workloadsWithoutQualityCondition: readonly string[]
  /** 처리량이 추정값이고, 처리량에 따라 결론이 달라지는 대안의 ID다. */
  readonly throughputSensitiveOptions: readonly string[]
  /**
   * 업무 길이와 측정 길이가 달라 가장 가까운 측정 길이의 곡선으로 GPU 수를 산정한 하드웨어 대안의 ID다(D2). 근사값은
   * 실제 처리량과 다를 수 있으므로, 결론에 영향을 주는지와 관계없이 조건을 붙인다.
   */
  readonly approximatedThroughputOptions: readonly string[]
  /** 응답 속도 목표가 있지만 선택한 대안의 응답 속도를 확인하지 못한 업무의 ID다. */
  readonly responseSpeedUnconfirmed: readonly string[]
  /** 선택한 좌석형 대안의 ID다. 좌석형 요금은 요금제의 사용량 한도를 넘는 사용량을 포함하지 않는다. */
  readonly seatSubscriptionOptions: readonly string[]
  /** 가격을 공급업체 견적이나 공개 가격표로 검증하지 않은 기준정보 릴리스의 ID다. */
  readonly unverifiedPriceReleases: readonly string[]
  /** 채택한 라우팅에서 일부 요청을 원래 요구 등급보다 낮은 모델로 처리하는 업무다. */
  readonly qualityTierBelowRequired?: readonly string[]
}

/**
 * recommend는 결론을 표시한다. conditional은 조건을 붙여 결론을 표시한다.
 * comparison_only는 결론 없이 비교 결과와 사유만 표시한다.
 */
export type DecisionStatus = 'recommend' | 'conditional' | 'comparison_only'

export type { DecisionGateReasonCode }

export interface DecisionGateReason {
  readonly code: DecisionGateReasonCode
  /** 사유에 해당하는 대상이다. NOT_COMPARABLE은 비교 조건 문제 코드를 담는다. */
  readonly subjects: readonly string[]
}

export interface DecisionGate {
  readonly status: DecisionStatus
  readonly reasons: readonly DecisionGateReason[]
}

/**
 * 결론 표시 조건을 점검한다. 선택 값이 모두 산정되고, 비교 조건이 일치하고, 업무별 품질 조건이
 * 설정되어야 결론을 표시한다. 하나라도 충족하지 않으면 comparison_only이며, 실패한 조건을 모두 반환한다.
 * 결론 표시 조건을 충족해도, 가격을 검증하지 않았거나, 추정 처리량이 결론에 영향을 주거나, 근사 곡선의 하드웨어
 * 대안을 선택했거나, 선택한 대안의 응답 속도를 확인하지 못한 업무가 있거나, 좌석형 대안을 선택했으면,
 * conditional이다. 가격 검증 사유는 모든 금액에 영향을 주므로, 조건부 사유의 첫 항목으로 반환한다.
 */
export function evaluateDecisionGate(input: DecisionGateInput): DecisionGate {
  const blockingReasons = [
    reasonIfAny(
      DECISION_GATE_REASON_CODES.incompleteCost,
      input.selectedCosts
        .filter(({ cost }) => cost.status === 'unknown')
        .map(({ subjectId }) => subjectId),
    ),
    ...(input.comparability.comparable
      ? []
      : [
          reason(
            DECISION_GATE_REASON_CODES.notComparable,
            input.comparability.issues.map(({ code }) => code),
          ),
        ]),
    reasonIfAny(
      DECISION_GATE_REASON_CODES.qualityConditionMissing,
      input.workloadsWithoutQualityCondition,
    ),
  ].flat()
  if (blockingReasons.length > 0) {
    return gate('comparison_only', blockingReasons)
  }
  const conditions = [
    ...reasonIfAny(DECISION_GATE_REASON_CODES.priceUnverified, input.unverifiedPriceReleases),
    ...reasonIfAny(
      DECISION_GATE_REASON_CODES.qualityTierBelowRequired,
      input.qualityTierBelowRequired ?? [],
    ),
    ...reasonIfAny(
      DECISION_GATE_REASON_CODES.estimatedThroughput,
      input.throughputSensitiveOptions,
    ),
    ...reasonIfAny(
      DECISION_GATE_REASON_CODES.throughputApproximated,
      input.approximatedThroughputOptions,
    ),
    ...reasonIfAny(
      DECISION_GATE_REASON_CODES.responseSpeedUnconfirmed,
      input.responseSpeedUnconfirmed,
    ),
    ...reasonIfAny(DECISION_GATE_REASON_CODES.seatUsageLimit, input.seatSubscriptionOptions),
  ]
  return conditions.length > 0 ? gate('conditional', conditions) : gate('recommend', [])
}

function reasonIfAny(
  code: DecisionGateReasonCode,
  subjects: readonly string[],
): DecisionGateReason[] {
  return subjects.length === 0 ? [] : [reason(code, subjects)]
}

function reason(code: DecisionGateReasonCode, subjects: readonly string[]): DecisionGateReason {
  return Object.freeze({ code, subjects: Object.freeze([...new Set(subjects)]) })
}

function gate(status: DecisionStatus, reasons: readonly DecisionGateReason[]): DecisionGate {
  return Object.freeze({ status, reasons: Object.freeze([...reasons]) })
}
