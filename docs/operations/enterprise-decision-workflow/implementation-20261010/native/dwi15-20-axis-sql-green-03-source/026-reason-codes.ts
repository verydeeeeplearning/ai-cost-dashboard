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
  missingRequestCount: 'MISSING_REQUEST_COUNT',
  missingThroughput: 'MISSING_THROUGHPUT',
  missingCommitmentHistory: 'MISSING_COMMITMENT_HISTORY',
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
  workloadCurveMissing: 'WORKLOAD_CURVE_MISSING',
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
  throughputApproximated: 'THROUGHPUT_APPROXIMATED',
  responseSpeedUnconfirmed: 'RESPONSE_SPEED_UNCONFIRMED',
  seatUsageLimit: 'SEAT_USAGE_LIMIT',
  priceUnverified: 'PRICE_UNVERIFIED',
  qualityTierBelowRequired: 'QUALITY_TIER_BELOW_REQUIRED',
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

/** 최적화 실험을 업무에 적용하지 않은 사유 코드다. */
export const EXPERIMENT_SKIP_REASONS = Object.freeze({
  /** 좌석형 대안은 요청 수와 토큰 수로 비용이 바뀌지 않는다. */
  seatOption: 'SEAT_OPTION',
  /** GPU 대안은 캐시와 배치 처리의 효과를 산정할 근거가 없다. */
  gpuOption: 'GPU_OPTION',
  /** API 대안은 단가 조건과 GPU 운영 조건이 없다. */
  apiOption: 'API_OPTION',
  /** GPU 구매 대안은 단가 조건이 없다. */
  purchaseOption: 'PURCHASE_OPTION',
  /** 하드웨어 비교에서 추가한 대안은 입력한 단가 조건 1개의 가격만 있다. */
  hardwareOption: 'HARDWARE_OPTION',
  noCachePricing: 'NO_CACHE_PRICING',
  noBatchPricing: 'NO_BATCH_PRICING',
  /** 사람이 응답을 기다리는 업무는 배치로 처리하지 않는다. */
  interactiveWorkload: 'INTERACTIVE_WORKLOAD',
  /** 응답 속도 목표가 있는 업무는 배치로 처리하지 않는다. */
  responseTarget: 'RESPONSE_TARGET',
  /** 하위 대안이 현재 선택한 대안과 같다. */
  sameOption: 'SAME_OPTION',
  /** 하위 대안의 품질 등급이 현재 선택한 대안보다 낮지 않다. */
  notLowerTier: 'NOT_LOWER_TIER',
  /** 하위 대안이 품질 등급 외의 업무 조건(데이터 처리, 사용 방식, 응답 속도)을 충족하지 않는다. */
  routedOptionIneligible: 'ROUTED_OPTION_INELIGIBLE',
} as const)

/** 최적화 실험이 비용 외에 영향을 주는 조건의 코드다. 실험 결과와 함께 확인해야 한다. */
export const EXPERIMENT_IMPACT_CODES = Object.freeze({
  /** 요구 품질 등급보다 낮은 대안으로 처리하는 요청이 있다. */
  qualityTierBelowRequired: 'QUALITY_TIER_BELOW_REQUIRED',
  /** 하위 대안의 응답 속도 자료가 없어 응답 속도 목표 충족 여부를 확인하지 못했다. */
  responseSpeedUnconfirmed: 'RESPONSE_SPEED_UNCONFIRMED',
  /** 새 단가 조건이 요구하는 약정 기간이다. */
  commitmentMonths: 'COMMITMENT_MONTHS',
  /** GPU 가동률을 높이면 요청 대기 시간이 늘 수 있다. */
  utilizationIncreased: 'UTILIZATION_INCREASED',
  /** 여유율을 낮추면 수요 증가에 대응할 용량이 줄어든다. */
  headroomReduced: 'HEADROOM_REDUCED',
} as const)

export type SearchReasonCode = CodeOf<typeof SEARCH_REASON_CODES>
export type EligibilityViolationCode = CodeOf<typeof ELIGIBILITY_VIOLATION_CODES>
export type UnconfirmedConditionCode = CodeOf<typeof UNCONFIRMED_CONDITION_CODES>
export type ComparabilityIssueCode = CodeOf<typeof COMPARABILITY_ISSUE_CODES>
export type DecisionGateReasonCode = CodeOf<typeof DECISION_GATE_REASON_CODES>
export type SelectionErrorReason = CodeOf<typeof SELECTION_ERROR_REASONS>
export type DecisionConditionCode = CodeOf<typeof DECISION_CONDITION_CODES>
export type ExperimentSkipReason = CodeOf<typeof EXPERIMENT_SKIP_REASONS>
export type ExperimentImpactCode = CodeOf<typeof EXPERIMENT_IMPACT_CODES>
