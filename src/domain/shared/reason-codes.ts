// 사유 코드를 이 파일에서만 정의한다. 화면 문구와 내보내기 파일은 이 코드로 사유 설명을 연결한다.

type CodeOf<T> = T[keyof T]

/** 여러 구성 요소를 합산할 때 사유가 하나로 정해지지 않으면 사용하는 사유 코드다. */
export const COST_AGGREGATE_REASON = Object.freeze({
  noComponents: 'NO_COMPONENTS',
  allComponentsNotApplicable: 'ALL_COMPONENTS_NOT_APPLICABLE',
  incompleteComponents: 'INCOMPLETE_COMPONENTS',
} as const)

/** 값을 산정하지 못했거나 적용할 수 없는 사유 코드다. */
export const REASON_CODES = Object.freeze({
  missingPrice: 'MISSING_PRICE',
  missingThroughput: 'MISSING_THROUGHPUT',
  zeroUsers: 'ZERO_USERS',
  zeroRequests: 'ZERO_REQUESTS',
  zeroAllocationWeight: 'ZERO_ALLOCATION_WEIGHT',
  zeroBaseline: 'ZERO_BASELINE',
  zeroBudget: 'ZERO_BUDGET',
  responseSpeedUnsupported: 'RESPONSE_SPEED_UNSUPPORTED',
} as const)

/** 전환 지점이나 처리량 임계값을 찾지 못한 사유 코드다. */
export const SEARCH_REASON_CODES = Object.freeze({
  noCrossoverInRange: 'NO_CROSSOVER_IN_RANGE',
  fixedCostExceeds: 'FIXED_COST_EXCEEDS',
  minCapacityCostExceeds: 'MIN_CAPACITY_COST_EXCEEDS',
  notFoundInRange: 'NOT_FOUND_IN_RANGE',
} as const)

/** 업무 조건을 충족하지 않아 배포 방식을 차단한 사유 코드다. */
export const ELIGIBILITY_VIOLATION_CODES = Object.freeze({
  tierInsufficient: 'TIER_INSUFFICIENT',
  dataConstraint: 'DATA_CONSTRAINT',
  responseSpeedInsufficient: 'RESPONSE_SPEED_INSUFFICIENT',
  usageModeUnsupported: 'USAGE_MODE_UNSUPPORTED',
} as const)

/**
 * 근거가 없어 업무 조건의 충족 여부를 확인하지 못한 사유 코드다. 배포 방식을 차단하지 않는다. 결론 표시 조건의 사유
 * 코드와 같은 문자열을 사용한다.
 */
export const UNCONFIRMED_CONDITION_CODES = Object.freeze({
  responseSpeed: 'RESPONSE_SPEED_UNCONFIRMED',
  seatUsageLimit: 'SEAT_USAGE_LIMIT',
} as const)

/** 배포 방식 간 비교 조건이 다른 사유 코드다. */
export const COMPARABILITY_ISSUE_CODES = Object.freeze({
  pricingCondition: 'PRICING_CONDITION',
  costBoundary: 'COST_BOUNDARY',
  demandBasis: 'DEMAND_BASIS',
} as const)

/** 결론을 표시하지 않거나 조건을 붙여 표시하는 사유 코드다. */
export const DECISION_GATE_REASON_CODES = Object.freeze({
  incompleteCost: 'INCOMPLETE_COST',
  notComparable: 'NOT_COMPARABLE',
  qualityConditionMissing: 'QUALITY_CONDITION_MISSING',
  estimatedThroughput: 'ESTIMATED_THROUGHPUT',
  responseSpeedUnconfirmed: 'RESPONSE_SPEED_UNCONFIRMED',
  seatUsageLimit: 'SEAT_USAGE_LIMIT',
} as const)

/**
 * 결론이 유지되는 조건의 코드다. THROUGHPUT_AT_LEAST는 GPU당 월 처리량이 값 이상일 때,
 * THROUGHPUT_BELOW는 값 미만일 때 기준 처리량의 비교 결과가 유지된다는 뜻이다.
 */
export const DECISION_CONDITION_CODES = Object.freeze({
  throughputAtLeast: 'THROUGHPUT_AT_LEAST',
  throughputBelow: 'THROUGHPUT_BELOW',
} as const)

/** 업무별 배포 방식 선택을 거부한 사유 코드다. */
export const SELECTION_ERROR_REASONS = Object.freeze({
  missingSelection: 'MISSING_SELECTION',
  unknownWorkload: 'UNKNOWN_WORKLOAD',
  unknownOption: 'UNKNOWN_OPTION',
  ineligibleOption: 'INELIGIBLE_OPTION',
} as const)

export type SearchReasonCode = CodeOf<typeof SEARCH_REASON_CODES>
export type EligibilityViolationCode = CodeOf<typeof ELIGIBILITY_VIOLATION_CODES>
export type UnconfirmedConditionCode = CodeOf<typeof UNCONFIRMED_CONDITION_CODES>
export type ComparabilityIssueCode = CodeOf<typeof COMPARABILITY_ISSUE_CODES>
export type DecisionGateReasonCode = CodeOf<typeof DECISION_GATE_REASON_CODES>
export type SelectionErrorReason = CodeOf<typeof SELECTION_ERROR_REASONS>
export type DecisionConditionCode = CodeOf<typeof DECISION_CONDITION_CODES>
