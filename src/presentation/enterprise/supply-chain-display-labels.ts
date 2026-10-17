/** 기존 공급망 비교 화면의 표시 의미를 공유합니다. 판정과 원값을 바꾸지 않습니다. */
export const supplyChainCoverageLabels = {
  direct_only: '직접비 범위',
  full_tca: '전체 TCA 범위',
  unknown: '비용 범위 미확인',
} as const
export const supplyChainCostBasisLabels = {
  cash: '현금 지급',
  period_cost: '기간 원가',
  commitment: '약정',
  incremental: '추가 비용',
  avoidable: '회피 가능한 비용',
} as const
export const supplyChainEligibilityLabels = {
  eligible: '해당 조건에서 확인',
  excluded: '필수 조건 미충족',
  pending_validation: '조건 확인 필요',
} as const
export const supplyChainConditionLabels = {
  quality: '품질',
  slo: '서비스 기준 (SLO)',
  capability: '능력·언어',
  policy: '정책',
} as const
export const supplyChainStateLabels = { pass: '충족', fail: '미충족', unknown: '미확인' } as const
export const supplyChainConstraintLabels = {
  budget: '예산',
  quality: '품질',
  human_minutes: '공수',
  response_time_ms: '응답시간',
} as const
export const supplyChainConstraintStateLabels = {
  satisfied: '충족',
  violated: '미충족',
  undetermined: '미확인',
} as const
export const supplyChainResultUnitLabels = { item: '항목', request: '요청' } as const

export const supplyChainJointExplanation =
  '공동 충족은 같은 관측 모집단에서 품질과 서비스 기준을 함께 충족한 업무를 직접 센 결과입니다. 공동 충족 업무당 원가는 이 건수를 분모로 사용합니다. 누락은 따로 표시하며, 분모가 0이거나 미확인이면 원가는 미확인입니다.'
