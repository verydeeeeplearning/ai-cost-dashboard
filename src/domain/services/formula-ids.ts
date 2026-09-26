/** 계산 근거에 기록하는 산식 ID다. 화면은 이 ID로 산식 설명을 연결한다. */
export const FORMULA_IDS = Object.freeze({
  periodDemand: 'demand.period_tokens',
  periodDemandByUsers: 'demand.period_tokens_by_users',
  apiTokenCost: 'api.token_cost',
  apiTokenCostDiscounted: 'api.token_cost_discounted',
  gpuSizing: 'capacity.gpu_count',
  gpuSizingByResponseSpeed: 'capacity.gpu_count_by_response_speed',
  monthlyThroughput: 'capacity.monthly_throughput',
  gpuRent: 'self_host.gpu_rent',
  gpuPurchase: 'self_host.gpu_purchase',
  recurringCost: 'recurring.component_cost',
  cumulativeTco: 'tco.cumulative',
  sharedAllocation: 'shared.token_share_allocation',
  sharedUserAllocation: 'shared.user_share_allocation',
  seatSubscription: 'seat.subscription_cost',
  costPerUser: 'unit.cost_per_user',
  monthlyCostPerUser: 'unit.monthly_cost_per_user',
  costPerRequest: 'unit.cost_per_request',
  budgetVariance: 'budget.variance',
  currencyConversion: 'currency.conversion',
} as const)

/** 계산 근거에 기록하는 가정 코드다. */
export const ASSUMPTION_CODES = Object.freeze({
  hoursPerMonth: 'HOURS_PER_MONTH',
  secondsPerHour: 'SECONDS_PER_HOUR',
  monthsPerYear: 'MONTHS_PER_YEAR',
  pricingCondition: 'PRICING_CONDITION',
  throughputSource: 'THROUGHPUT_SOURCE',
  responseSpeed: 'RESPONSE_SPEED',
  costBasis: 'COST_BASIS',
  allocationBasis: 'ALLOCATION_BASIS',
  seatBilling: 'SEAT_BILLING',
  exchangeRateAsOf: 'EXCHANGE_RATE_AS_OF',
} as const)
