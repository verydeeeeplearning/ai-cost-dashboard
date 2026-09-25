// 화면 문구를 이 파일에서만 정의한다. 결론과 안내 문구에는 '최적', '정확', '실시간', '검증 완료'를 쓰지 않는다.

export const QUALITY_TIER_LABELS: Readonly<Record<string, string>> = {
  basic: 'Basic',
  balanced: 'Balanced',
  flagship: 'Flagship',
}

export const COST_STATUS_LABELS: Readonly<Record<string, string>> = {
  calculated: '산정',
  unknown: '미산정',
  not_applicable: '적용 불가',
}

/** 미산정·적용 불가 사유 코드의 설명이다. */
export const REASON_LABELS: Readonly<Record<string, string>> = {
  MISSING_PRICE: '단가 없음',
  MISSING_THROUGHPUT: 'GPU 처리량 없음',
  ZERO_USERS: '사용자 없음',
  ZERO_ALLOCATION_WEIGHT: '배분할 사용량 없음',
  ZERO_BASELINE: '기준안 금액이 0',
  NO_COMPONENTS: '산정할 비용 요소 없음',
  ALL_COMPONENTS_NOT_APPLICABLE: '적용할 비용 요소 없음',
  INCOMPLETE_COMPONENTS: '일부 비용 미산정',
}

/** 누락 입력 필드의 이름이다. */
export const FIELD_LABELS: Readonly<Record<string, string>> = {
  pricePerGpu: 'GPU 단가',
  pricePerUnit: '단위 단가',
  inputPrice: '입력 토큰 단가',
  outputPrice: '출력 토큰 단가',
  throughputPerGpu: 'GPU당 월 처리량',
}

/** 비용 요소의 이름이다. */
export const COMPONENT_LABELS: Readonly<Record<string, string>> = {
  compute: '연산 비용',
  personnel: '인력비',
  software: '소프트웨어비',
  facility: '시설비',
  maintenance: '유지보수비',
}

export const DATA_REQUIREMENT_LABELS: Readonly<Record<string, string>> = {
  any: '데이터 조건 없음',
  self_managed_only: '자체 관리 환경 필요',
}

export const PRICING_CONDITION_LABELS: Readonly<Record<string, string>> = {
  on_demand: '온디맨드',
  reserved_1_month: '1개월 예약',
  reserved_1_year: '1년 예약',
  reserved_3_year: '3년 약정',
}

/** 산식 ID별 이름과 설명이다. 계산 엔진의 산식 설명과 같은 내용을 화면 문구로 옮긴다. */
export const FORMULA_LABELS: Readonly<
  Record<string, { readonly title: string; readonly formula: string }>
> = {
  'demand.period_tokens': {
    title: '업무 토큰 수요',
    formula:
      '월 토큰 = 직원 수 × 참여율 × 1인당 일 요청 수 × 배수 × 월 사용일 × 요청당 토큰. 기간 토큰은 월 토큰 × 개월 수다.',
  },
  'api.token_cost': {
    title: 'API 토큰 비용',
    formula: '비용 = 입력 토큰 ÷ 100만 × 입력 단가 + 출력 토큰 ÷ 100만 × 출력 단가',
  },
  'capacity.gpu_count': {
    title: '필요 GPU 수',
    formula:
      'GPU 수 = 올림(월 토큰 × 여유율 ÷ GPU당 월 처리량)을 임대·구매 단위의 배수로 다시 올림한 값',
  },
  'self_host.gpu_rent': {
    title: 'GPU 임대 비용',
    formula: '비용 = GPU 수(단위 단가이면 단위 수) × 시간당 단가 × 730시간 × 개월 수',
  },
  'self_host.gpu_purchase': {
    title: 'GPU 구매 비용',
    formula:
      '비용 = 새로 구매한 GPU 수(단위 단가이면 단위 수) × 구매 단가. 이미 보유한 GPU는 다시 구매하지 않는다.',
  },
  'recurring.component_cost': {
    title: '반복 비용',
    formula:
      '월 금액 × 개월 수, 연 금액 × 개월 수 ÷ 12, GPU당 월 금액 × GPU 수 × 개월 수 중 금액 기준에 맞는 식',
  },
  'shared.token_share_allocation': {
    title: '공유 비용 배분',
    formula:
      '대안의 공유 비용을 업무별 월 토큰 비중으로 나눈 값이다. 배분 합계는 배분 전 총액과 같다.',
  },
  'tco.cumulative': {
    title: '누적 비용',
    formula: '기간별 비용의 누적 합이다. 할인율과 잔존가치는 반영하지 않는다.',
  },
  'unit.cost_per_user': { title: '인당 비용', formula: '비용 ÷ 사용자 수' },
}

/** 근거 입력값의 이름이다. */
export const EVIDENCE_INPUT_LABELS: Readonly<Record<string, string>> = {
  employees: '직원 수',
  participationRate: '참여율',
  requestsPerUserPerDay: '1인당 일 요청 수',
  inputTokensPerRequest: '요청당 입력 토큰',
  outputTokensPerRequest: '요청당 출력 토큰',
  multiplier: '배수',
  workingDaysPerMonth: '월 사용일',
  months: '개월 수',
  inputTokens: '입력 토큰',
  outputTokens: '출력 토큰',
  inputPrice: '입력 단가',
  outputPrice: '출력 단가',
  monthlyTokens: '월 토큰',
  headroomFactor: '여유율',
  throughputPerGpu: 'GPU당 월 처리량',
  gpusPerUnit: '단위당 GPU 수',
  provisionedGpus: 'GPU 수',
  rentalUnits: '임대 단위 수',
  pricePerGpu: 'GPU 단가',
  pricePerUnit: '단위 단가',
  previouslyOwnedGpus: '보유 GPU 수',
  purchasedGpus: '구매 GPU 수',
  purchasedUnits: '구매 단위 수',
  amount: '금액',
  activeGpus: 'GPU 수',
  total: '배분 전 총액',
}

/** 근거 입력값의 단위다. 목록에 없는 단위는 그대로 표시한다. */
export const UNIT_LABELS: Readonly<Record<string, string>> = {
  persons: '명',
  'requests/user/day': '회/인·일',
  'tokens/request': '토큰/요청',
  factor: '배',
  'days/month': '일/월',
  months: '개월',
  tokens: '토큰',
  'tokens/month': '토큰/월',
  'tokens/GPU-month': '토큰/GPU·월',
  'GPUs/unit': 'GPU/단위',
  GPUs: '개',
  units: '단위',
}

export const ASSUMPTION_LABELS: Readonly<Record<string, string>> = {
  HOURS_PER_MONTH: '월 시간',
  MONTHS_PER_YEAR: '연 개월 수',
  PRICING_CONDITION: '단가 조건',
  THROUGHPUT_SOURCE: '처리량 출처',
  COST_BASIS: '금액 기준',
  ALLOCATION_BASIS: '배분 기준',
}

export const ASSUMPTION_VALUE_LABELS: Readonly<Record<string, string>> = {
  estimated: '추정값',
  measured: '측정값',
  token_share: '토큰 비중',
  per_month: '월 금액',
  per_year: '연 금액',
  per_gpu_month: 'GPU당 월 금액',
  purchase: '구매',
}

export const COPY = {
  appTitle: 'AI 비용 의사결정 대시보드',
  appDescription: '업무별 조건을 충족하는 AI 배포 방식을 비교하고, 비용 근거를 확인한다.',
  violations: {
    tierInsufficient: (offered: string) => `모델 등급 부족(${offered})`,
    dataConstraint: '자체 관리 환경 필요',
  },
  periodRange: (first: string, last: string) => `${first}~${last} 누적`,
  tokens: (value: string) => `${value} 토큰`,
  knownPartial: (amount: string) => `확인된 부분 ${amount}`,
  matrix: {
    caption: '업무별 배포 방식 조합',
    workloadHeader: '업무와 조건',
    blocked: '조건 불충족',
    sharedAllocation: '공유 비용 배분값',
    selected: '선택함',
    baseline: '기준안',
    deltaIfSelected: (delta: string) => `선택 시 ${delta}`,
    evidenceButton: '근거',
    cellLabel: (workload: string, option: string) => `${workload} · ${option}`,
    evidenceLabel: (workload: string, option: string) => `${workload} · ${option} 금액 근거 보기`,
    tierAtLeast: (tier: string) => `${tier} 이상`,
    tierUnset: '품질 조건 미설정',
    missingComponents: (components: string) => `${components} 미포함`,
    optionKind: { api: 'API', gpu: '자체 운영' },
    purchase: '구매',
  },
  summary: {
    heading: '선택 조합 합계',
    selectedTotal: (range: string) => `선택 조합 ${range}`,
    baselineDelta: '기준안 대비',
    baselineTotal: '기준안',
    periodTable: '기간별 비용',
    periodColumn: '기간',
    selectedColumn: '선택 조합',
    baselineColumn: '기준안',
    composition: '배포 방식별 비용 구성',
    comparability: '비교 조건 점검',
    comparable: '비교 조건 일치: 같은 수요, 같은 GPU 단가 조건, 같은 비용 포함 범위로 계산했다.',
    notComparable: '비교 조건이 다르다. 아래 차이를 확인한 뒤 결론을 판단한다.',
    missingComponents: (option: string, components: string) => `${option}: ${components} 미포함`,
    pricingCondition: 'GPU 단가 조건이 대안마다 다르다',
    demandBasis: '대안마다 수요 기준이 다르다',
  },
  panel: {
    label: '시나리오 입력',
    pricingCondition: 'GPU 단가 조건',
    pricingHint: '모든 GPU 임대 대안에 같은 단가 조건을 적용한다.',
    employees: '직원 수',
    employeesOf: (period: string) => `${period} 직원 수`,
    workloads: '업무별 조건',
    requiredTier: '요구 품질 등급',
    dataRequirement: '데이터 처리 조건',
    participation: (period: string) => `${period} 참여율(%)`,
    tierUnset: '품질 조건 미설정(결론 표시 안 함)',
    defaultTier: (tier: string) => `기준정보 기본값: ${tier}`,
    errors: {
      MISSING: '값을 입력한다',
      INVALID_DECIMAL: '숫자로 입력한다',
      TOO_LONG: '입력이 너무 길다',
      participationRange: '0%~100% 사이로 입력한다',
      employeesRange: '0 이상으로 입력한다',
      INELIGIBLE_OPTION: '업무 조건을 충족하지 않는 배포 방식을 선택했다',
      UNKNOWN_OPTION: '기준정보에 없는 배포 방식이다',
    },
    baselinePrefix: '기준안',
  },
  evidence: {
    close: '닫기',
    inputs: '입력값',
    nameColumn: '항목',
    valueColumn: '값',
    sourceColumn: '출처',
    userInput: '사용자 입력',
    computed: '계산값',
    missingValue: '값 없음',
    assumptions: '계산 가정',
    periodCost: (cost: string) => `배분 금액 ${cost}`,
  },
  mixPage: {
    title: '업무별 배포 방식 조합',
    description:
      '업무마다 조건을 충족하는 배포 방식을 하나씩 선택한다. 합계는 선택한 조합만 더하고 공유 비용은 대안마다 한 번 계산한다.',
    status: '계산 상태',
    calculating: '입력을 반영해 다시 계산하는 중이다.',
    invalid: '입력 오류를 고치면 다시 계산한다. 아래 결과는 이전 입력 기준이다.',
    loading: '기준정보를 불러와 계산하는 중이다.',
    failed: (code: string, message: string) => `계산할 수 없다(${code}): ${message}`,
    evidenceTitle: (workload: string, option: string) => `${workload} · ${option} 금액 근거`,
  },
  gate: {
    loading: '시나리오를 불러오는 중이다.',
    SHARE_STATE_INVALID:
      '공유 링크의 시나리오를 해석할 수 없다. 링크가 잘렸거나 바뀌었는지 확인한다.',
    SHARE_STATE_VERSION_MISMATCH:
      '다른 버전의 앱에서 만든 공유 링크다. 링크를 만든 사람에게 다시 요청한다.',
    other: (code: string, message: string) => `시나리오를 준비할 수 없다(${code}): ${message}`,
    startWithDefault: '기본 시나리오로 시작',
  },
  nav: {
    label: '화면',
    summary: '의사결정 요약',
    mix: '업무별 조합',
    crossover: '전환 지점',
  },
  statement: {
    status: {
      recommend: '결론',
      conditional: '조건부 결론',
      comparison_only: '비교 결과',
    } as Readonly<Record<string, string>>,
    budget: (range: string, total: string) => `선택 조합의 ${range} 예상 비용은 ${total}이다.`,
    mix: (range: string, total: string) =>
      `업무별로 선택한 배포 방식 조합의 ${range} 예상 비용은 ${total}이다.`,
    mixWithBaseline: (
      range: string,
      total: string,
      difference: string,
      rate: string,
      direction: string,
    ) =>
      `업무별로 선택한 배포 방식 조합의 ${range} 예상 비용은 ${total}이며 기준안보다 ${difference}(${rate}) ${direction}.`,
    savingsLower: (range: string, difference: string, rate: string) =>
      `선택 조합은 기준안보다 ${range} 예상 비용이 ${difference}(${rate}) 낮다.`,
    savingsHigher: (range: string, difference: string, rate: string) =>
      `선택 조합은 기준안보다 ${range} 예상 비용이 ${difference}(${rate}) 높아 비용 절감 기회가 없다.`,
    savingsSame: (range: string) => `선택 조합과 기준안의 ${range} 예상 비용이 같다.`,
    savingsUnknown: (range: string) => `선택 조합의 ${range} 예상 비용은 기준안과 비교할 수 없다.`,
    lower: '낮다',
    higher: '높다',
    comparisonBudget: (range: string, total: string) =>
      `결론을 표시하지 않는다. 비교 결과: 선택 조합 ${range} 예상 비용 ${total}.`,
    comparisonBaseline: (selected: string, baseline: string, range: string) =>
      `결론을 표시하지 않는다. 비교 결과: 선택 조합 ${selected}, 기준안 ${baseline}(${range}).`,
    selectionItem: (workload: string, option: string) => `${workload}: ${option}`,
    conditions: {
      THROUGHPUT_BELOW: (value: string, subject: string) =>
        `GPU당 월 처리량이 ${value} 미만일 때 이 비교 결과가 유지된다(${subject}).`,
      THROUGHPUT_AT_LEAST: (value: string, subject: string) =>
        `GPU당 월 처리량이 ${value} 이상일 때 이 비교 결과가 유지된다(${subject}).`,
    },
    reasons: {
      INCOMPLETE_COST: (subjects: string) => `비용을 산정하지 못한 업무: ${subjects}`,
      NOT_COMPARABLE: (subjects: string) => `비교 조건이 다른 항목: ${subjects}`,
      QUALITY_CONDITION_MISSING: (subjects: string) =>
        `품질 조건을 설정하지 않은 업무: ${subjects}`,
      ESTIMATED_THROUGHPUT: (subjects: string) => `GPU 처리량이 추정값인 대안: ${subjects}`,
    },
    comparabilityIssues: {
      COST_BOUNDARY: '비용 포함 범위',
      PRICING_CONDITION: 'GPU 단가 조건',
      DEMAND_BASIS: '수요 기준',
    } as Readonly<Record<string, string>>,
  },
  summaryPage: {
    title: '의사결정 요약',
    description:
      '결정 질문마다 결론, 결론이 달라지는 조건, 비교 조건 점검 결과, 확인이 필요한 가정을 보여준다. 결론은 결론 표시 조건을 충족할 때만 표시한다.',
    questionTabs: '결정 질문',
    questions: {
      budget: '필요 예산',
      deployment_mix: '배포 방식 선택',
      savings: '비용 절감 기회',
    } as Readonly<Record<string, string>>,
    viewModeGroup: '보기 방식',
    viewModes: { review: '검토 보기', presentation: '발표 보기' },
    selectionList: '업무별 선택',
    conditionsList: '결론이 유지되는 조건',
    reasonsList: '결론을 표시하지 않는 사유',
    conditionalReasonsList: '조건을 붙인 사유',
    shareButton: '공유 링크 만들기',
    shareLabel: '공유 링크',
    shareStatus: '공유 상태',
    copied: '공유 링크를 복사했다.',
    copyManually: '공유 링크를 선택해 복사한다.',
    shareFailed: '공유 링크를 만들 수 없다. 입력 값의 길이를 확인한다.',
    exportButton: 'CSV 내보내기',
    exportFailed: (code: string) => `CSV 파일을 만들 수 없다(${code}).`,
    editAssumptions: '가정 변경',
    periodsTable: '기간별 예상 비용',
    periodColumn: '기간',
    periodCostColumn: '기간 비용',
    cumulativeColumn: '누적 비용',
    baselineCard: '기준안 대비',
    selectedLabel: '선택 조합',
    baselineLabel: '기준안',
    loading: '의사결정 요약을 계산하는 중이다.',
    failed: (code: string, message: string) => `요약을 계산할 수 없다(${code}): ${message}`,
  },
  checklist: {
    label: '결론 표시 조건 점검',
    ok: '일치',
    notOk: '불일치',
    demand: '같은 수요로 계산',
    demandIssue: '대안마다 수요 기준이 다르다',
    pricing: '같은 GPU 단가 조건',
    pricingIssue: 'GPU 단가 조건이 대안마다 다르다',
    boundary: '같은 비용 포함 범위',
    boundaryIssue: '비용 포함 범위가 다르다',
    quality: '품질 조건 설정 완료',
    qualityIssue: '품질 조건 미설정',
    cost: '모든 비용 산정 완료',
    costIssue: '미산정 비용 있음',
  },
  tipping: {
    title: '결론이 달라지는 조건',
    value: (tokens: string) => `GPU당 월 ${tokens}`,
    found: (threshold: string, period: string, usage: string, selfHost: string, api: string) =>
      `GPU당 월 처리량이 ${threshold} 이상이면 ${period} 사용량(월 ${usage})에서 ${selfHost}의 월 비용이 ${api}보다 낮다.`,
    current: (throughput: string, source: string) =>
      `현재 가정은 GPU당 월 ${throughput}(${source})이다.`,
    noneTitle: '자체 운영 전환 조건 없음',
    FIXED_COST_EXCEEDS: (operating: string) =>
      `운영 고정비(월 ${operating})만으로 API 월 비용 이상이어서 처리량을 높여도 자체 운영의 월 비용이 더 낮아지지 않는다.`,
    MIN_CAPACITY_COST_EXCEEDS:
      'GPU 최소 단위 비용과 운영 고정비의 합이 API 월 비용보다 커서 처리량을 높여도 자체 운영의 월 비용이 더 낮아지지 않는다.',
    NOT_FOUND_IN_RANGE: '탐색 범위 안에서는 자체 운영의 월 비용이 더 낮아지는 처리량이 없다.',
    unknown: (reason: string) => `처리량 임계값을 계산할 수 없다(${reason}).`,
    noOption: '비교할 GPU 임대 대안이 없다.',
    sources: { estimated: '추정값', measured: '측정값' } as Readonly<Record<string, string>>,
  },
  assumptions: {
    label: '확인이 필요한 가정',
    swing: (amount: string) => `변화 폭 ${amount}`,
    range: (low: string, high: string) => `낮음 ${low} · 높음 ${high}`,
    changesDecision: '이 가정에 따라 결론이 달라진다',
    empty: '기준정보에 가정 범위가 없다.',
  },
  changeRate: {
    higher: (percent: string) => `기준안보다 ${percent} 높음`,
    lower: (percent: string) => `기준안보다 ${percent} 낮음`,
    same: '기준안과 같음',
  },
  record: {
    line: (title: string, priceAsOf: string, verification: string, runId: string) =>
      `기준정보 ${title} · 가격 기준 ${priceAsOf} · ${verification} · 계산 실행 ${runId}`,
    unverified: '검증 전',
    verified: '가격 확인',
  },
} as const
