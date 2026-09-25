/** 계산 근거에 기록하는 산식 ID다. 화면은 이 ID로 산식 설명을 연결한다. */
export const FORMULA_IDS = Object.freeze({
  periodDemand: 'demand.period_tokens',
  apiTokenCost: 'api.token_cost',
  gpuSizing: 'capacity.gpu_count',
  gpuRent: 'self_host.gpu_rent',
  gpuPurchase: 'self_host.gpu_purchase',
  recurringCost: 'recurring.component_cost',
  cumulativeTco: 'tco.cumulative',
  sharedAllocation: 'shared.token_share_allocation',
  costPerUser: 'unit.cost_per_user',
} as const)

/** 계산 근거에 기록하는 가정 코드다. */
export const ASSUMPTION_CODES = Object.freeze({
  hoursPerMonth: 'HOURS_PER_MONTH',
  monthsPerYear: 'MONTHS_PER_YEAR',
  pricingCondition: 'PRICING_CONDITION',
  throughputSource: 'THROUGHPUT_SOURCE',
  costBasis: 'COST_BASIS',
  allocationBasis: 'ALLOCATION_BASIS',
} as const)

/** 미산정 값과 적용 불가 값의 사유 코드다. */
export const REASON_CODES = Object.freeze({
  missingPrice: 'MISSING_PRICE',
  missingThroughput: 'MISSING_THROUGHPUT',
  zeroUsers: 'ZERO_USERS',
  zeroAllocationWeight: 'ZERO_ALLOCATION_WEIGHT',
} as const)
