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

export const ORGANIZATION_ROLE_ORDER = ['viewer', 'editor', 'budget_approver', 'admin'] as const

export const ORGANIZATION_ROLE_LABELS = {
  viewer: '조회자',
  editor: '편집자',
  budget_approver: '예산 승인자',
  admin: '관리자',
} as const

export const ORGANIZATION_ROLE_DESCRIPTIONS = {
  viewer: '프로젝트를 조회한다.',
  editor: '프로젝트를 조회하고, 시나리오를 저장한다.',
  budget_approver: '프로젝트를 조회하고, 승인 예산을 결정한다.',
  admin: '조직의 모든 권한을 가진다.',
} as const

export const AUDIT_ACTION_LABELS = {
  'enterprise.review_request_changed': '고정 평가 검토 요청 변경',
  'enterprise.work_item_managed': '검토 작업 관리',
  'enterprise.work_signal_changed': '변화 신호 갱신',
  'enterprise.quality_binding_registered': '고정 품질 해석 정책 등록',
  'enterprise.quality_binding_withdrawn': '고정 품질 해석 정책 철회',
  'enterprise.analysis_model_fixed': '수요·운영 분석 모델 고정',
  'enterprise.feed_mapping_revised': '원천 업무 배부 매핑 개정',
  'enterprise.feed_sync_requested': '합성 원천 갱신 요청',
  'enterprise.analysis_job_requested': '고정 평가 분석 요청',
  'enterprise.analysis_job_transitioned': '고정 평가 분석 처리',
  'enterprise.feed_sync_transitioned': '합성 원천 갱신 처리',
  'enterprise.fact_batch_recorded': '원천 자료 수집 결과 기록',
  'provider.offering.created': '공급상품 등록',
  'provider.offering.revised': '공급상품 개정',
  'provider.price.recorded': '공급상품 가격 기록',
  'provider.applicability.recorded': '공급상품 근거 적용성 기록',
  'provider.input.frozen': '공급상품 입력 고정',
  'enterprise.customer_review_materials_revised': '고객 검토 자료 개정',
  'enterprise.customer_review_evaluated': '고객 검토 새 평가 생성',
  'enterprise.billing_demo_admitted': '합성 청구 원문 등록',
  'enterprise.billing_scope_mapping_revised': '청구 비교 범위 매핑 개정',
  'enterprise.project_workload_registered': '프로젝트 업무 등록',
  'enterprise.workload_binding_revised': '서비스 업무 매핑 개정',
  'enterprise.workload_split_policy_revised': '업무 분할 정책 개정',
  'enterprise.outcome_definition_revised': '업무 결과 정의 개정',
  'enterprise.requirement_revised': '업무 요구 조건 개정',
  'enterprise.operating_model_revised': '업무 운영 모델 개정',
  'enterprise.demand_policy_revised': '수요 정책 개정',
  'enterprise.redeployment_plan_revised': '재투입 계획 개정',
  'enterprise.redeployment_event_recorded': '재투입 단계 사건 기록',
  'enterprise.measurement.previewed': '측정 자료 미리보기',
  'enterprise.measurement.validated': '측정 자료 검토',
  'enterprise.measurement.rejected': '측정 자료 거절',
  'enterprise.measurement.confirmed': '측정 자료 확정',
  'enterprise.measurement.replaced': '측정 자료 대체',
  'enterprise.observation.revised': '관측 개정',
  'enterprise.observation.evaluated': '관측 경제성 평가',
  'enterprise.tca_evaluated': 'TC 고정 평가 저장',
  'enterprise.cost_ledger_revised': 'TC 비용 원장 개정',
  'enterprise.cost_input_snapshot_captured': '비용 계산 입력 고정',
  'enterprise.support_policy_revised': '지원 요금 정책 개정',
  'enterprise.support_charge_recorded': '지원 요금 계산 고정',
  'enterprise.baseline_mapping_revised': '고정 예산 분류 개정',
  'enterprise.resource_pool_revised': '공유 자원 개정',
  'enterprise.resource_usage_revised': '자원 사용 개정',
  'enterprise.resource_allocation_revised': '자원 배부 개정',
  'enterprise.commercial_contract_revised': '구매 계약 개정',
  'enterprise.capital_plan_revised': '자본 계획 개정',
  'enterprise.portfolio_revised': '투자 조합 개정',
  'enterprise.portfolio_evaluated': '투자 조합 평가 저장',
  'enterprise.portfolio_decided': '투자 조합 선택 기록',
  'enterprise.portfolio_budget_reserved': '투자 예산 예약',
  'enterprise.portfolio_budget_released': '투자 예산 예약 해제',
  'enterprise.evidence.source_created': '근거 출처 등록',
  'enterprise.evidence.recorded': '근거 고정 저장',
  'enterprise.evidence.retention_revised': '원문 보존 정책 개정',
  'enterprise.evidence.raw_expired': '합성 원문 보존 만료',
  'enterprise.evidence.source_revised': '근거 출처 개정',
  'enterprise.evidence.state_changed': '근거 상태 변경',
  'enterprise.evidence.rights_reviewed': '근거 이용 권리 확인',
  'enterprise.evidence.applicability_recorded': '근거 적용 범위 기록',
  'enterprise.decision_case.created': '안건 생성',
  'enterprise.decision_case.revised': '안건 개정',
  'enterprise.service.created': '전사 업무 생성',
  'enterprise.customer_review_created': '고객 검토 입력서 생성',
  'enterprise.service.revised': '전사 업무 개정',
  'enterprise.decision_evaluated': '안건 평가 저장',
  'enterprise.decision_recorded': '안건 선택 기록',
  'enterprise.portfolio_authorized': '투자 한도 승인',
  'enterprise.portfolio_budget_linked': '투자 한도와 프로젝트 예산 연결',
  'enterprise.revenue_import_previewed': '매출 수입 미리보기',
  'enterprise.revenue_import_confirmed': '매출 자료 확정',
  'enterprise.revenue_import_replaced': '매출 자료 대체',
  'enterprise.evaluation_exported': '고정 평가 내보내기',
  'enterprise.review_export_shared': '인증된 고정 출력 참조 생성',
  'enterprise.review_export_share_revoked': '고정 출력 참조 취소',
  'enterprise.contract_consumption_revised': '계약 사용량 개정',
  'organization.created': '조직 생성',
  'organization.renamed': '조직 이름 변경',
  'invitation.created': '초대 생성',
  'invitation.revoked': '초대 취소',
  'invitation.accepted': '초대 수락',
  'invitation.declined': '초대 거절',
  'membership.roles_changed': '역할 변경',
  'membership.removed': '구성원 제거',
  'platform_role.granted': '플랫폼 역할 부여',
  'platform_role.revoked': '플랫폼 역할 회수',
  'user.deleted': '계정 삭제',
  'reference_release.loaded': '기준정보 적재',
  'project.created': '프로젝트 생성',
  'project.updated': '프로젝트 변경',
  'project.archived': '프로젝트 보관',
  'project.restored': '프로젝트 보관 해제',
  'scenario.created': '시나리오 생성',
  'scenario.renamed': '시나리오 이름 변경',
  'scenario.forked': '시나리오 복제',
  'scenario.archived': '시나리오 보관',
  'scenario.restored': '시나리오 보관 해제',
  'scenario.revision_saved': '개정본 저장',
  'calculation.completed': '계산 실행 완료',
  'calculation.failed': '계산 실행 실패',
  'scenarios.imported': '시나리오 가져오기',
  'budget_baseline.approved': '승인 예산 승인',
  'budget_baseline.superseded': '승인 예산 대체',
  'budget_baseline.withdrawn': '승인 예산 철회',
  'public_link.issued': '공개 링크 발급',
  'public_link.revoked': '공개 링크 폐기',
  'catalog_evidence.downloaded': '원문 근거 내려받기',
  'reference_file.imported': '가격 파일 입력',
  'ingestion.completed': '가격 수집 완료',
  'ingestion.partial': '가격 수집 일부 완료',
  'ingestion.failed': '가격 수집 실패',
  'ingestion.resumed': '가격 수집 재개',
  'fx.revisions_created': '참고 환율 추가',
  'fx.manual_created': '조직 수동 환율 추가',
  'fx.policy_changed': '조직 기본 환율 변경',
  'billing.import_created': '실적 파일 미리보기 등록',
  'billing.import_confirmed': '실적 배치 확정',
  'billing.import_rejected': '실적 배치 반려',
  'billing.connection_created': '청구 연결 추가',
  'billing.connection_changed': '청구 연결 변경',
  'billing.sync_completed': '청구 API 수집',
  'billing.mapping_created': '실적 프로젝트 매핑 추가',
  'actuals.periods_created': '예산 기간 날짜 지정',
  'catalog.change_set_created': '가격 변경 세트 생성',
  'catalog.change_set_updated': '가격 변경 세트 수정',
  'catalog.validated': '가격 변경 검증',
  'catalog.submitted': '가격 변경 검토 요청',
  'catalog.approved': '가격 변경 승인',
  'catalog.rejected': '가격 변경 반려',
  'catalog.published': '가격 버전 발행',
  'catalog.withdrawn': '가격 버전 철회',
  'model_performance.published': '모델 성능 발행',
  'model_performance.mapping_approved': '성능 모델 대응 승인',
  'model_performance.withdrawn': '모델 성능 철회',
  'comparison.created': '저장 비교 생성',
} as const

/** 미산정·적용 불가 사유 코드의 설명이다. */
export const REASON_LABELS: Readonly<Record<string, string>> = {
  EMPLOYER_BURDEN_UNCONFIRMED: '임금 외 사용자 부담금 미확인',
  FIXED_COST_CLASSIFICATION_UNCONFIRMED: '고정비 분류 미확인',
  MISSING_PRICE: '단가 없음',
  OUT_OF_MEASURED_RANGE: '측정 범위 밖',
  MISSING_REQUEST_COUNT: '요청당 비용의 요청 수 미확인',
  PRICE_MISSING: '평가 조건에 맞는 가격 없음',
  PRICE_AMBIGUOUS: '평가 조건에 맞는 가격 중복',
  PRICE_CONDITION_UNSUPPORTED: '가격 조건의 선택 또는 계산 지원 확인 필요',
  PRICE_EFFECTIVE_DATE_UNKNOWN: '가격 적용일 미확인',
  FX_REQUIRED: '가격 환산에 필요한 고정 환율 없음',
  MISSING_THROUGHPUT: 'GPU 처리량 없음',
  MEASURED_CONTEXT_UNSUPPORTED: '변경한 요청 길이의 GPU 측정 근거를 확인해야 한다',
  ADOPTED_IMPROVEMENT_NOT_APPLICABLE: '현재 선택과 개선 규칙의 적용 조건을 확인해야 한다',
  WORKLOAD_COST_NOT_ESTIMATED: '업무 비용을 산정하지 못했다',
  BRANCH_COST_NOT_PRESERVED: '당시 처리 분기 비용 근거를 보관하지 않았다',
  MISSING_COMMITMENT_HISTORY: '이전 약정 구성 이력 미확인',
  ZERO_USERS: '사용자 없음',
  ZERO_REQUESTS: '요청 없음',
  ZERO_BUDGET: '예산이 0',
  ZERO_ALLOCATION_WEIGHT: '배분할 사용량 없음',
  ZERO_BASELINE: '기준안 금액이 0',
  NO_COMPONENTS: '산정할 비용 요소 없음',
  ALL_COMPONENTS_NOT_APPLICABLE: '적용할 비용 요소 없음',
  INCOMPLETE_COMPONENTS: '일부 비용 미산정',
  RESPONSE_SPEED_UNSUPPORTED: '목표 응답 속도가 측정 범위 밖',
}

/** 누락 입력 필드의 이름이다. */
export const FIELD_LABELS: Readonly<Record<string, string>> = {
  employerBurden: '사회보험·퇴직·복리후생 등 사용자 부담금',
  fixedCostClassification: '고정비 분류',
  pricePerGpu: 'GPU 단가',
  pricePerUnit: '단위 단가',
  pricePerSeat: '좌석당 월 단가',
  inputPrice: '입력 토큰 단가',
  outputPrice: '출력 토큰 단가',
  cacheReadPrice: '캐시 읽기 단가',
  cacheWritePrice: '캐시 쓰기 단가',
  batchDiscountRate: '배치 할인율',
  batchInputPrice: '배치 입력 단가',
  batchOutputPrice: '배치 출력 단가',
  batchCacheReadPrice: '배치 캐시 읽기 단가',
  batchCacheWritePrice: '배치 캐시 쓰기 단가',
  upfrontPerUnit: '구성 단위 선납액',
  billedHoursPerMonth: '월 과금 시간',
  rentalCommitmentHistory: '이전 약정 구성 이력',
  throughputPerGpu: 'GPU당 월 처리량',
  throughputCurve: '처리량 곡선',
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

/** 대안이 데이터를 처리하는 환경이다. */
export const DATA_ENVIRONMENT_LABELS: Readonly<Record<string, string>> = {
  provider_managed: '공급업체 환경',
  self_managed: '자체 관리 환경',
}

/** 비용 포함 범위의 요소별 상태다. */
export const BOUNDARY_STATUS_LABELS: Readonly<Record<string, string>> = {
  calculated: '산정',
  bundled: '가격에 포함',
  excluded: '미포함',
}

/** 좌석형 구독의 결제 방식이다. */
export const SEAT_BILLING_LABELS: Readonly<Record<string, string>> = {
  monthly: '월 결제',
  annual: '연 결제',
}

/** GPU 대안의 호스팅 방식이다. */
export const HOSTING_LABELS: Readonly<Record<string, string>> = {
  hyperscaler: 'Hyperscaler',
  neocloud: 'NeoCloud',
  on_premise: '자체 구축',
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
      '월 토큰 = 직원 수 × 참여율 × 1인당 일 요청 수 × 배수 × 월 근무일 × 요청당 토큰. 기간 토큰은 월 토큰 × 개월 수다.',
  },
  'demand.period_tokens_by_users': {
    title: '업무 토큰 수요(업무별 사용자 수)',
    formula:
      '월 토큰 = 업무별 사용자 수 × 1인당 일 요청 수 × 배수 × 월 근무일 × 요청당 토큰. 기간 토큰은 월 토큰 × 개월 수다.',
  },
  'api.token_cost': {
    title: 'API 토큰 비용',
    formula: '비용 = 입력 토큰 ÷ 100만 × 입력 단가 + 출력 토큰 ÷ 100만 × 출력 단가',
  },
  'api.token_cost_discounted': {
    title: 'API 토큰 비용(캐시·배치 적용)',
    formula:
      '비용 = (입력 토큰 × {(1 − 캐시 읽기 비중 − 캐시 쓰기 비중) × 입력 단가 + 캐시 읽기 비중 × 캐시 읽기 단가 + 캐시 쓰기 비중 × 캐시 쓰기 단가} + 출력 토큰 × 출력 단가) ÷ 100만 × (1 − 배치 비중 × 배치 할인율). 공급업체 가격 문서에 따라 캐시 단가와 배치 할인을 함께 적용한다.',
  },
  'api.token_cost_batch_prices': {
    title: 'API 토큰 비용(배치 항목별 단가)',
    formula:
      '비용 = 일반 요청의 입력·출력·캐시 비용 × (1 − 배치 비중) + 배치 요청의 입력·출력·캐시 비용 × 배치 비중. 입력·출력·캐시 단가는 과금 항목별로 적용하고, 배치 캐시 조합 가격이 없으면 해당 부분은 미산정이다.',
  },
  'api.price_revision_cost': {
    title: '조건별 개정의 API 비용',
    formula:
      '비용 = 입력·출력·캐시 항목의 과금 토큰 ÷ 100만 × 조건별 USD 단가 + 요청 수 × 요청당 USD 단가. 일반·배치 비중과 요청당 컨텍스트·캐시 TTL을 각각 적용하며, 원문 통화는 고정 환율 개정으로 환산한다.',
  },
  'capacity.gpu_count': {
    title: '필요 GPU 수',
    formula:
      'GPU 수 = 올림(월 토큰 × 여유율 ÷ GPU당 월 처리량)을 임대·구매 단위의 배수로 다시 올림한 값. 가동률을 바꾼 비용 절감 실험에서는 GPU당 월 처리량 = 환산 전 GPU당 월 처리량 × 목표 가동률 ÷ 기준 가동률이다.',
  },
  'capacity.gpu_count_by_response_speed': {
    title: '응답 속도별 필요 GPU 수',
    formula:
      'GPU 수 = 올림(Σ 업무별 월 토큰 × 여유율 ÷ 업무에 적용하는 GPU당 월 처리량)을 임대·구매 단위의 배수로 다시 올림한 값. 응답 속도 목표가 있는 업무는 처리량 곡선에서 목표 응답 속도의 처리량을 사용하고, 목표가 없는 업무는 기본 처리량을 사용한다. 측정점 사이는 선형 보간하고, 가장 느린 측정점보다 느린 목표는 그 측정점의 처리량을 사용한다. 가동률을 바꾼 비용 절감 실험에서는 곡선을 포함한 처리량을 목표 가동률 ÷ 기준 가동률의 비율로 환산한다. 따라서 업무마다 GPU당 월 처리량 = 환산 전 GPU당 월 처리량 × 목표 가동률 ÷ 기준 가동률이다.',
  },
  'capacity.gpu_count_by_workload_curve': {
    title: '업무별 측정 곡선의 필요 GPU 수',
    formula:
      'GPU 수 = 올림(Σ 업무별 월 토큰 × 여유율 ÷ 업무의 GPU당 월 처리량)을 임대 단위의 배수로 다시 올림한 값. 업무의 GPU당 월 처리량 = GPU 1개의 초당 토큰 × 3,600초 × 월 730시간 × 가동률이며, 하드웨어 비교 화면과 같게 1토큰 미만은 버린다. GPU 1개의 초당 토큰은 업무 곡선에서 운영점 응답 속도의 값이다. 운영점 응답 속도는 응답 속도 목표가 있으면, 목표 응답 속도이고, 목표가 없으면, 하드웨어를 적용할 때 정한 운영점이다. 측정점 사이는 선형 보간하고, 측정 범위 밖(가장 느린 측정점보다 느리거나 가장 빠른 측정점보다 빠른) 운영점은 산정하지 않는다.',
  },
  'self_host.gpu_rent': {
    title: 'GPU 임대 비용',
    formula:
      '비용 = GPU 수(단위 단가이면 단위 수) × 시간당 단가 × 월 과금 시간 × 개월 수. 월 단가는 개월 수만 적용한다. 구형 시간 단가의 기본값은 월 730시간이다.',
  },
  'self_host.gpu_purchase': {
    title: 'GPU 구매 비용',
    formula:
      '비용 = 새로 구매한 GPU 수(단위 단가이면 단위 수) × 구매 단가. 이미 보유한 GPU는 다시 구매하지 않는다.',
  },
  'self_host.gpu_rent_commitment': {
    title: 'GPU 약정 임대 현금 지출',
    formula:
      '비용 = 신규·갱신한 구성 단위 수 × 약정 선납액 + 약정 중인 구성의 과금 수량 × 반복 단가. 선납액은 약정 시작 시 계상하고, 약정이 끝나기 전의 수요 감소로 반환하지 않는다. 시간 단가이면 고정한 과금 시간만 적용하고, 월 단가에 시간 수를 곱하지 않는다.',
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
  'shared.sole_workload_allocation': {
    title: '공유 비용 배분',
    formula:
      '토큰이 없는 업무가 대안을 선택한 유일한 업무이므로, 토큰 비중으로 나누지 않고 대안 비용 전체를 그 업무 금액으로 사용한다.',
  },
  'shared.sole_workload_seat_allocation': {
    title: '좌석형 대안 비용 배분',
    formula:
      '사용자가 없는 업무가 좌석형 대안을 선택한 유일한 업무이므로, 사용자 수 비중으로 나누지 않고 대안 비용 전체를 그 업무 금액으로 사용한다.',
  },
  'shared.equal_workload_allocation': {
    title: '공유 비용 배분',
    formula:
      '대안을 선택한 모든 업무에 토큰이 없으므로, 토큰 비중으로 나누지 않고 대안 비용을 업무 수로 똑같이 나눈 값이다. 배분 합계는 배분 전 총액과 같다.',
  },
  'shared.equal_workload_seat_allocation': {
    title: '좌석형 대안 비용 배분',
    formula:
      '좌석형 대안을 선택한 모든 업무에 사용자가 없으므로, 사용자 수 비중으로 나누지 않고 대안 비용을 업무 수로 똑같이 나눈 값이다. 배분 합계는 배분 전 총액과 같다.',
  },
  'shared.user_share_allocation': {
    title: '좌석형 대안 비용 배분',
    formula:
      '좌석형 대안의 비용을 업무별 사용자 수 비중으로 나눈 값이다. 배분 합계는 배분 전 총액과 같다.',
  },
  'seat.subscription_cost': {
    title: '좌석형 구독 비용',
    formula:
      '비용 = 좌석 수 × 좌석당 월 단가 × 개월 수. 좌석 수는 업무별 사용자 수 합계와 기간 직원 수 중 작은 값을 올림한 값이고, 사용자가 있으면 최소 좌석 수 이상이다. 요금제의 사용량 한도를 넘는 사용량의 추가 비용은 포함하지 않는다.',
  },
  'tco.cumulative': {
    title: '누적 비용',
    formula: '기간별 비용의 누적 합이다. 할인율과 잔존가치는 반영하지 않는다.',
  },
  'unit.cost_per_user': { title: '인당 비용', formula: '비용 ÷ 사용자 수' },
  'unit.monthly_cost_per_user': {
    title: '직원 1인당 월 비용',
    formula:
      '직원 1인당 월 비용 = 비용 ÷ 직원·월. 직원·월은 기간마다 직원 수 × 개월 수를 더한 값이다. 같은 직원이 여러 업무를 사용할 수 있으므로 업무별 사용자 수의 합계 대신 직원 수를 기준으로 한다.',
  },
  'unit.cost_per_request': {
    title: '요청 1건당 비용',
    formula:
      '요청 1건당 비용 = 비용 ÷ 요청 수. 요청 수는 업무마다 사용자 수 × 1인당 일 요청 수 × 배수 × 월 근무일 × 개월 수를 더한 값이다.',
  },
  'budget.variance': {
    title: '예산 대비 차이',
    formula: '차이 = 비용 전망 − 예산, 비율 = 차이 ÷ 예산. 차이가 양수이면 전망이 예산을 넘는다.',
  },
  'currency.conversion': {
    title: '환율 적용',
    formula:
      '표시 금액 = 계산 금액 × 적용 환율. 금액은 기준정보 통화로 계산을 마친 뒤 결과를 표시할 때 한 번만 환산한다.',
  },
  'capacity.monthly_throughput': {
    title: 'GPU당 월 처리량',
    formula:
      'GPU당 월 처리량 = GPU 1개의 초당 토큰 × 3,600초 × 월 730시간 × 가동률. 처리량을 크게 잡지 않도록 1토큰 미만은 버린다.',
  },
  'hardware.operating_point_throughput': {
    title: '운영점의 GPU당 초당 토큰',
    formula:
      '운영점 응답 속도와 같은 측정점이 있으면, 해당 측정점의 처리량을 사용한다. 운영점이 측정점 사이에 있으면, 운영점 양쪽의 측정점을 직선으로 연결해 처리량을 구한다(선형 보간). 운영점이 측정 범위 밖이면, 값을 추정하지 않는다.',
  },
  'hardware.curve_metrics': {
    title: '하드웨어 곡선 지표',
    formula:
      '측정점마다 1M 토큰당 비용 = GPU 시간당 단가 × 1,000,000 ÷ (GPU당 초당 토큰 × 3,600초), $1당 토큰 = GPU당 초당 토큰 × 3,600초 ÷ GPU 시간당 단가. 가동률 100% 기준이며, 가격이 없으면, GPU당 처리량만 표시한다.',
  },
}

/** 근거 입력값의 이름이다. */
export const EVIDENCE_INPUT_LABELS: Readonly<Record<string, string>> = {
  employees: '직원 수',
  participationRate: '참여율',
  requestsPerUserPerDay: '1인당 일 요청 수',
  inputTokensPerRequest: '요청당 입력 토큰',
  outputTokensPerRequest: '요청당 출력 토큰',
  multiplier: '배수',
  workingDaysPerMonth: '월 근무일',
  months: '개월 수',
  inputTokens: '입력 토큰',
  outputTokens: '출력 토큰',
  inputPrice: '입력 단가',
  outputPrice: '출력 단가',
  inputPriceTokens: '일반 입력 과금 토큰',
  outputPriceTokens: '일반 출력 과금 토큰',
  cacheReadPriceTokens: '일반 캐시 읽기 과금 토큰',
  cacheWritePriceTokens: '일반 캐시 쓰기 과금 토큰',
  batchInputPriceTokens: '배치 입력 과금 토큰',
  batchOutputPriceTokens: '배치 출력 과금 토큰',
  batchCacheReadPriceTokens: '배치 캐시 읽기 과금 토큰',
  batchCacheWritePriceTokens: '배치 캐시 쓰기 과금 토큰',
  requestContextTokens: '요청당 컨텍스트 토큰',
  cacheTtlSeconds: '캐시 보존 시간',
  valuationDate: '가격 평가일',
  priceRevisionId: '가격 개정 ID',
  conversionFxRevisionId: '가격 환산 환율 개정 ID',
  nativeRate: '원문 단가',
  nativeUnitQuantity: '원문 단가의 기준 수량',
  nativeCurrencyPerUsd: '고정 환산 환율',
  publicFallback: '공개 대체 가격 개정',
  requestPrice: '요청당 단가',
  batchRequestPrice: '배치 요청당 단가',
  batchRequests: '배치 요청 수',
  cacheReadShare: '캐시 읽기 비중',
  cacheWriteShare: '캐시 쓰기 비중',
  cacheReadPrice: '캐시 읽기 단가',
  cacheWritePrice: '캐시 쓰기 단가',
  batchShare: '배치 처리 비중',
  batchDiscountRate: '배치 할인율',
  batchInputPrice: '배치 입력 단가',
  batchOutputPrice: '배치 출력 단가',
  batchCacheReadPrice: '배치 캐시 읽기 단가',
  batchCacheWritePrice: '배치 캐시 쓰기 단가',
  monthlyTokens: '월 토큰',
  headroomFactor: '여유율',
  throughputPerGpu: 'GPU당 월 처리량',
  baseThroughputPerGpu: '환산 전 GPU당 월 처리량',
  baseUtilization: '기준 가동률',
  targetUtilization: '목표 가동률',
  gpusPerUnit: '단위당 GPU 수',
  responseSpeed: '목표 응답 속도',
  provisionedGpus: 'GPU 수',
  rentalUnits: '임대 단위 수',
  newRentalUnits: '신규·갱신 구성 단위 수',
  rentalUnitMonths: '과금 구성 단위·개월',
  confirmedRentalUnitMonths: '확인된 과금 구성 단위·개월',
  billedUnitHours: '과금 구성 단위·시간',
  billedGpuHours: '과금 GPU·시간',
  billedHoursPerMonth: '월 과금 시간',
  commitmentMonths: '실제 약정 개월',
  upfrontPerUnit: '구성 단위 선납액',
  pricePerGpu: 'GPU 단가',
  pricePerUnit: '단위 단가',
  previouslyOwnedGpus: '보유 GPU 수',
  purchasedGpus: '구매 GPU 수',
  purchasedUnits: '구매 단위 수',
  amount: '금액',
  activeGpus: 'GPU 수',
  activeGpuMonths: '과금 GPU·개월',
  confirmedGpuMonths: '확인된 과금 GPU·개월',
  total: '배분 전 총액',
  tokensPerSecondPerGpu: 'GPU 1개의 초당 토큰',
  operatingPoint: '운영점 응답 속도',
  utilization: '가동률',
  annual: '기간 비용',
  tokens: '토큰',
  users: '사용자 수',
  userMonths: '사용자·월',
  requests: '요청 수',
  forecast: '비용 전망',
  budget: '예산',
  minimumSeats: '최소 좌석 수',
  seats: '좌석 수',
  pricePerSeat: '좌석당 월 단가',
  exchangeRate: '적용 환율',
  referenceExchangeRate: '기준정보 환율',
  lowerInteractivity: '운영점보다 낮은 측정점의 응답 속도',
  lowerTokensPerSecondPerGpu: '운영점보다 낮은 측정점의 GPU 1개 초당 토큰',
  upperInteractivity: '운영점보다 높은 측정점의 응답 속도',
  upperTokensPerSecondPerGpu: '운영점보다 높은 측정점의 GPU 1개 초당 토큰',
  measuredPoints: '측정점 수',
}

/** 산식마다 이름이 다른 근거 입력값이다. 없으면 EVIDENCE_INPUT_LABELS를 사용한다. */
export const FORMULA_INPUT_LABELS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'unit.cost_per_user': { total: '비용' },
  'unit.monthly_cost_per_user': { total: '비용', userMonths: '직원·월' },
  'unit.cost_per_request': { total: '비용' },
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
  'user-months': '인·월',
  requests: '건',
  'tokens/GPU-month': '토큰/GPU·월',
  'GPUs/unit': 'GPU/단위',
  GPUs: '개',
  units: '단위',
  'unit-months': '구성 단위·개월',
  'unit-hours': '구성 단위·시간',
  'GPU-months': 'GPU·개월',
  'GPU-hours': 'GPU·시간',
  'hours/month': '시간/월',
  seconds: '초',
  'USD/request': '달러/요청',
  'tokens/s': '토큰/초',
  'tokens/s/user': '토큰/초(사용자당)',
  seats: '석',
  'KRW/USD': '원/달러',
  points: '개',
}

export const ASSUMPTION_LABELS: Readonly<Record<string, string>> = {
  RENTAL_RENEWAL_POLICY: '약정 갱신 가정',
  HOURS_PER_MONTH: '월 시간',
  SECONDS_PER_HOUR: '시간당 초',
  MONTHS_PER_YEAR: '연 개월 수',
  PRICING_CONDITION: '단가 조건',
  THROUGHPUT_SOURCE: '처리량 출처',
  RESPONSE_SPEED: '응답 속도',
  COST_BASIS: '금액 기준',
  ALLOCATION_BASIS: '배분 기준',
  SEAT_BILLING: '결제 방식',
  EXCHANGE_RATE_AS_OF: '기준정보 환율 기준일',
  PRICE_SOURCE: '가격 출처',
  INTERPOLATION: '운영점 처리량 산정 방식',
  LENGTH_MATCH: '측정 길이',
}

export const ASSUMPTION_VALUE_LABELS: Readonly<Record<string, string>> = {
  same_terms: '견적 기간에 같은 조건으로 갱신',
  estimated: '추정값',
  measured: '측정값',
  token_share: '토큰 비중',
  user_share: '사용자 수 비중',
  monthly: '월 결제',
  annual: '연 결제',
  per_month: '월 금액',
  per_year: '연 금액',
  per_gpu_month: 'GPU당 월 금액',
  purchase: '구매',
  unconfirmed: '반영하지 못함(처리량 곡선 없음)',
  sole_workload: '대안 비용 전체(대안을 선택한 유일한 업무이며 토큰이 없음)',
  sole_workload_without_users: '대안 비용 전체(대안을 선택한 유일한 업무이며 사용자가 없음)',
  equal_workloads: '업무 수로 균등 배분(대안을 선택한 모든 업무에 토큰이 없음)',
  equal_workloads_without_users: '업무 수로 균등 배분(대안을 선택한 모든 업무에 사용자가 없음)',
  org_quote: '조직 견적',
  public_list: '공개 임대 가격',
  reference_estimate: '참고 추정가(SemiAnalysis)',
  linear: '운영점 양쪽 측정점의 선형 보간',
  measured_point: '측정점 값',
  exact: '업무 길이와 같은 측정 길이',
  nearest_scenario: '업무 길이에 가장 가까운 측정 길이(근사값)',
}

/** 금액 표시의 기본 주어다. 요약 화면은 추천 조합 기준으로 계산하면 '추천 조합'을 사용한다. */
const SELECTED_MIX = '선택 조합'

/** 결론 문장의 기본 주어다. 금액 표시의 주어(SELECTED_MIX)보다 길게 쓴다. */
const SELECTED_MIX_STATEMENT = '업무별로 선택한 배포 방식 조합'

export const COPY = {
  appTitle: 'AI 비용 의사결정 대시보드',
  appDescription: '업무별 조건을 충족하는 AI 배포 방식을 비교하고, 비용 근거를 확인한다.',
  unexpectedError: '예상하지 못한 오류가 발생했다. 페이지를 새로 고친 뒤 다시 시도한다.',
  staleResult: '다시 계산하지 못해 이전 입력 기준 결과를 표시한다.',
  /** 가로로 스크롤하는 영역의 이름이다. 영역을 감싼 절과 이름이 겹치지 않도록 표와 차트를 구분한다. */
  /** 모델·가격 목록의 공급업체별 가격 비교표다(2D 6-3). */
  vendorPrices: {
    title: '공급업체별 가격',
    note: '혼합 단가는 입력 3 : 출력 1로 섞은 100만 토큰당 USD 단가다. 조건(판매 경로, 양자화, 서비스 등급, 리전, 가격 종류)이 다른 가격은 다른 행으로 표시한다. 확인일은 가격 개정의 적용 시작일이다.',
    columns: {
      provider: '공급업체',
      condition: '조건',
      input: '입력(1M)',
      output: '출력(1M)',
      blended: '혼합 단가(1M)',
      checkedOn: '확인일',
      marks: '구분',
      choice: '계산 가격',
    },
    choose: '이 공급업체 가격으로 계산',
    reset: '기본 가격으로 계산',
    choiceNote:
      '공급업체를 선택하면 현재 시나리오에서 이 모델을 사용하는 API 대안의 입력·출력 단가를 그 공급업체의 가격으로 계산한다. 기본 가격으로 계산하면 선택을 해제한다.',
    channel: { direct: '직판', csp_managed: 'CSP 관리형', aggregator: '집계기 경유' },
    fullPrecision: '원본 정밀도',
    globalRegion: '리전 구분 없음',
    notEstimated: '미산정',
    noDate: '확인일 없음',
    freshness: {
      fresh: '30일 이내 확인',
      check: '확인 필요(31~90일)',
      stale: '오래됨(90일 초과)',
    },
    marks: {
      lowest: '최저가',
      current: '현재 계산 가격',
      aggregator: '집계기 기준 가격',
      openrouter: 'OpenRouter 경유 가격',
      contract: '계약가',
    },
  },
  scrollRegion: {
    table: (name: string) => `${name} 표`,
    chart: (name: string) => `${name} 차트`,
  },
  violations: {
    tierInsufficient: (offered: string) => `모델 등급 부족(${offered})`,
    dataConstraint: '자체 관리 환경 필요',
    responseSpeed: (offered: string) => `응답 속도 부족(최대 ${offered} 토큰/초)`,
    usageMode: '자동 실행 업무에 적용 불가',
    workloadCurveMissing: '해당 업무에 적용하지 않은 하드웨어',
  },
  periodRange: (first: string, last: string) => `${first}~${last} 누적`,
  periodSpan: (first: string, last: string) => `${first}~${last}`,
  tokens: (value: string) => `${value} 토큰`,
  knownPartial: (amount: string) => `확인된 부분 ${amount}`,
  matrix: {
    caption: '업무별 배포 방식 조합',
    selectGuide:
      '칸을 눌러 업무별 배포 방식을 선택한다. 칸에 마우스를 올리거나 선택하면 모델과 선택 시 차액을 표시한다.',
    rowLowest: '업무 최저',
    workloadHeader: '업무와 조건',
    blocked: '조건 불충족',
    sharedAllocation: '배분값',
    allocationDescription:
      '배분값은 GPU·좌석형 대안의 전체 비용이나 API 대안의 고정비를 업무별로 나눈 금액을 포함한다. 배분 방법은 금액 근거에서 확인한다.',
    sharedAllocationHint:
      'GPU 대안의 비용 전체를 업무별로 배분한 값이다. 배분 방법은 금액 근거에서 확인할 수 있다.',
    seatAllocationHint:
      '좌석형 대안의 비용 전체를 업무별로 배분한 값이다. 배분 방법은 금액 근거에서 확인할 수 있다.',
    apiAllocationHint:
      'API 토큰 비용에 고정비 배분액이 포함된 값이다. 고정비 배분 방법은 금액 근거에서 확인할 수 있다.',
    seatUsageLimit: '사용량 한도 초과분 제외',
    automated: '자동 실행',
    selected: '선택함',
    baseline: '기준안',
    deltaIfSelected: (delta: string) => `선택 시 ${delta}`,
    cellLabel: (workload: string, option: string) => `${workload} · ${option}`,
    evidenceLabel: (workload: string, option: string) => `${workload} · ${option} 금액 근거 보기`,
    tierAtLeast: (tier: string) => `${tier} 이상`,
    tierUnset: '품질 조건 미설정',
    missingComponents: (components: string) => `${components} 미포함`,
    responseSpeedUnconfirmed: '응답 속도 확인 필요',
    optionKind: { api: 'API', gpu: '자체 운영', seat: '좌석형 구독' },
    purchase: '구매',
    measuredCurve: '측정 곡선',
    modelSummary: (first: string, rest: number) => `${first} 외 ${rest}개`,
    dominantOnly: '우위 대안만 표시',
    dominantHint:
      '선택 시 합계가 같거나 낮고 품질 등급이 같거나 높은 대안이 있는 칸은 우위를 잃는다. 반면 확인 필요 조건(응답 속도 자료 없음, 좌석형 사용량 한도)이 있는 대안은 같은 확인 필요 조건을 모두 가진 대안에 대해서만 우위일 수 있다. 예를 들어 좌석형 칸은 사용량 한도를 확인하지 못했으므로 API 칸과 GPU 칸보다 우위로 판정하지 않는다. 선택 칸과 기준안 칸은 항상 표시한다.',
    notDominant: '우위 아님',
    betterOption: (option: string) => `더 나은 대안: ${option}`,
    hiddenDominated: (count: number) => `우위를 잃은 대안 ${count}개를 숨겼다`,
    hiddenBlocked: (count: number) => `조건을 충족하는 업무가 없는 대안 ${count}개를 숨겼다`,
    hiddenNames: (names: string) => `(${names})`,
    conditions: '운영 준비 조건',
    conditionsLabel: (option: string) => `${option} 운영 준비 조건 보기`,
  },
  summary: {
    heading: '선택 조합 합계',
    selectedTotal: (range: string) => `선택 조합 ${range}`,
    baselineDelta: (baseline: string) => `${baseline} 대비`,
    baselineTotal: (baseline: string) => baseline,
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
  conditions: {
    heading: '계산 조건',
    caption: '업무 조건과 수요 가정',
    workloadColumn: '업무',
    requiredTier: '요구 품질 등급',
    dataRequirement: '데이터 처리 조건',
    participationGroup: '참여율(%)',
    participation: (period: string) => `${period} 참여율(%)`,
    usersGroup: '사용자 수(명)',
    audienceGroup: '참여율(%) 또는 사용자 수(명)',
    users: (period: string) => `${period} 사용자 수`,
    demandGroup: '수요 가정',
    demandFields: {
      requestsPerUserPerDay: '1인당 일 요청 수',
      inputTokensPerRequest: '요청당 입력 토큰',
      outputTokensPerRequest: '요청당 출력 토큰',
      multiplier: '배수',
      workingDaysPerMonth: '월 근무일',
    },
    monthlyTokensGroup: '월 토큰 수요',
    responseTargetGroup: '응답 속도 목표',
    responseTargetFields: {
      outputTokens: '응답 출력 토큰',
      completionSeconds: '응답 완료 시간(초)',
    },
    responseTargetHeaders: {
      outputTokens: '출력 토큰',
      completionSeconds: '완료 시간(초)',
    },
    responseSpeed: (speed: string) => `응답 속도 ${speed} 토큰/초`,
    employeesOf: (period: string) => `${period} 직원 수`,
    pricingCondition: '단가 조건',
    pricingHint:
      '모든 GPU 임대 대안에 같은 단가 조건을 적용한다. 또한 좌석형 구독은 1년 예약과 3년 약정이면 연 결제 단가를, 온디맨드와 1개월 예약이면 월 결제 단가를 적용한다.',
    tierUnset: '품질 조건 미설정(결론 표시 안 함)',
    defaultTier: (tier: string) => `기준정보 기본값: ${tier}`,
    userInput: '사용자 입력 ·',
    defaultValue: (value: string) => `기준값 ${value}`,
    reset: (label: string) => `${label} 기준값으로 되돌리기`,
    hint: '수요 가정의 기준값은 워크북 값이다. 바꾼 값은 강조해 표시하고, 되돌리기 버튼으로 기준값을 다시 적용할 수 있다. 응답 속도 목표는 응답 1건의 출력 토큰 수와 완료 시간으로 정하며, 두 값을 비우면 응답 속도 조건을 확인하지 않는다.',
    errors: {
      MISSING: '값을 입력한다',
      INVALID_DECIMAL: '숫자로 입력한다',
      TOO_LONG: '입력이 너무 길다',
      participationRange: '0~100% 사이로 입력한다',
      nonNegativeRange: '0 이상으로 입력한다',
      positiveRange: '0보다 큰 숫자로 입력한다',
      daysRange: '0~31 사이로 입력한다',
      outputTokensRange: '0보다 크고 100,000 이하로 입력한다',
      secondsRange: '0보다 크고 3,600 이하로 입력한다',
      EXCEEDS_EMPLOYEES: '직원 수 이하로 입력한다',
      INELIGIBLE_OPTION: '업무 조건을 충족하지 않는 배포 방식을 선택했다',
      UNKNOWN_OPTION: '기준정보에 없는 배포 방식이다',
    },
    baselinePrefix: '기준안',
  },
  readiness: {
    title: (option: string) => `${option} 운영 준비 조건`,
    hardware: '하드웨어와 호스팅',
    rentalUnit: (gpusPerUnit: string) => `GPU ${gpusPerUnit}개 단위 임대`,
    hardwareDetail: (model: string, precision: string) => `${model} · ${precision}`,
    gpuPrice: 'GPU 가격',
    gpuPriceValue: (price: string) => `${price}/GPU·시간`,
    measurement: '측정 출처',
    snapshotDetail: (snapshotId: string, date: string) => `스냅숏 ${snapshotId} · ${date} 조회`,
    workloadCurve: (workload: string) => `${workload} 측정 곡선`,
    operatingPoint: (point: string, source: string) => `운영점 ${point}토큰/초(${source})`,
    measuredRange: (min: string, max: string) => `측정 범위 ${min}~${max}토큰/초`,
    operatingPointSources: {
      input: '비교 화면의 운영점',
      workload_target: '응답 속도 목표',
    },
    approximated: (isl: string, osl: string) =>
      `근사값: 측정 길이 ${isl}·${osl}토큰과 업무 길이가 다르다`,
    runLink: '측정 실행 기록',
    caption: '운영 준비 조건과 비교 범위',
    itemColumn: '항목',
    valueColumn: '값',
    sourceColumn: '원본 위치와 설명',
    fields: {
      staffFte: '필요 인력',
      leadTimeWeeks: '도입 기간',
      commitmentMonths: '약정 기간',
    },
    values: {
      staffFte: (value: string) => `${value} FTE`,
      leadTimeWeeks: (value: string) => `${value}주`,
      commitmentMonths: (value: string) => `${value}개월`,
    },
    noCommitment: '약정 없음',
    responseSpeed: '최대 응답 속도',
    speedValue: (value: string) => `${value} 토큰/초`,
    noCurve: '처리량 측정값 곡선이 없다',
    noSeatSpeed: '좌석형 구독은 기준정보에 응답 속도 항목이 없다',
    unknown: '미확인',
    related: (sourceRef: string) => `관련 자료 ${sourceRef}`,
    byPricing: (condition: string) => `단가 조건(${condition})에 따른 약정 기간이다`,
    byBilling: (condition: string, billing: string) =>
      `단가 조건(${condition})에 따른 ${billing} 약정 기간이다`,
    seatPrice: '좌석당 월 단가',
    seatPriceItem: (billing: string, price: string) => `${billing} ${price}`,
    applied: '(적용)',
    minimumSeats: '최소 좌석 수',
    minimumSeatsValue: (value: string) => `${value}석`,
    noMinimumSeats: '기준정보에 없음(적용하지 않음)',
    usageLimitExcluded: '사용량 한도 초과분 제외',
    model: '모델',
    environment: '처리 환경',
    boundary: '비용 포함 범위',
    boundaryGroup: (status: string, components: string) => `${status}: ${components}`,
    note: '미확인 항목은 비용 비교에 반영하지 않는다. 도입을 결정하기 전에 공급업체나 운영 조직에 확인해야 한다.',
  },
  evidence: {
    close: '닫기',
    open: '근거',
    inputs: '입력값',
    nameColumn: '항목',
    valueColumn: '값',
    sourceColumn: '출처',
    userInput: '사용자 입력',
    computed: '계산값',
    missingValue: '값 없음',
    assumptions: '계산 가정',
    periodCost: (cost: string) => `배분 금액 ${cost}`,
    conversionHeading: '표시 통화 환산',
    conversionAmounts: '항목별 환산 전 금액과 표시 금액',
    originalColumn: '환산 전 금액',
    shownColumn: '표시 금액',
    roundingNote:
      '표시 금액은 금액마다 반올림하므로, 표시 금액을 더한 값이 합계와 최소 단위만큼 다를 수 있다.',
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
    draft:
      '업무 조건을 입력한 뒤 후보를 비교하고 선택·기준 조합을 설정한다. 계산 조건을 아직 준비하지 않았다.',
    workloads: '업무·조건 입력',
    example: '예시 보기',
    SHARE_STATE_INVALID:
      '공유 링크의 시나리오를 해석할 수 없다. 링크가 잘렸거나 바뀌었는지 확인한다.',
    SHARE_STATE_VERSION_MISMATCH:
      '다른 버전의 앱에서 만든 공유 링크다. 링크를 만든 사람에게 다시 요청한다.',
    other: (code: string, message: string) => `시나리오를 준비할 수 없다(${code}): ${message}`,
    startWithDefault: '기본 시나리오로 시작',
    startWithDefaultHint:
      '입력 오류를 고치려면 기본 시나리오로 다시 시작한다. 이 시나리오에서 바꾼 입력은 적용되지 않는다.',
    startWithDefaultHintOther:
      '기본 시나리오로 다시 시작할 수 있다. 이 시나리오에서 바꾼 입력은 적용되지 않는다.',
    issue: (message: string, path: string) => `${message} (${path})`,
  },
  workloads: {
    title: '업무·조건',
    assumptionHint:
      '입력 칸의 숫자만 수요에 사용한다. 참고값은 선택한 필드의 적용 버튼으로 채운다. 응답 속도 목표는 두 값을 함께 입력하고, 두 칸을 비우면 조건을 확인하지 않는다.',
    intro:
      '사용자와 사용량, 품질·데이터·속도, 가정 근거를 차례로 확인한다. 빈칸은 예시나 0으로 계산하지 않는다.',
    workloadView: '업무 보기',
    tableView: '표 보기',
    mode: '견적 방식',
    chooseMode: '방식 선택',
    chooseWorkload: '대상 업무',
    check: '필수 입력 확인',
    compare: '조건으로 후보 비교',
    home: '검토 홈',
    readFailed: '업무 기준자료를 불러오지 못했다.',
    retry: '자료 조회 재시도',
    loading: '업무 기준자료를 불러오는 중이다.',
    missing: '월 수요: 계산 조건 입력 필요',
  },
  nav: {
    label: '화면',
    analysisTools: '분석 도구',
    management: '관리',
    currentOrganization: '현재 조직',
    organizationSettings: '조직 설정',
    audit: '감사 기록',
    catalogManagement: '가격 관리',
    account: '내 계정',
    privacy: '개인정보 처리 안내',
    summary: '의사결정 요약',
    mix: '업무별 조합',
    crossover: '전환 지점',
    hardware: 'GPU 하드웨어 비교',
    models: '모델 성능 비교',
    experiments: '비용 절감 실험',
    catalog: '모델·가격 목록',
    report: '검토 보고서',
  },
  account: {
    title: '내 계정',
    organizations: '소속 조직',
    invitations: '받은 초대',
    profile: '계정 정보',
    noInvitations: '받은 초대가 없다.',
    invitationEmailHint: '초대받은 이메일로 로그인해야 초대가 표시된다.',
    lastAdminHint: '다른 구성원에게 관리자 역할을 먼저 부여한다.',
    deletionNotice:
      '계정을 삭제하면, 이름과 이메일을 삭제한다. 조직에 저장한 프로젝트, 개정본, 계산 기록, 감사 기록은 조직의 기록으로 보존한다. 계정 삭제는 Clerk 계정 관리 창에서 수행한다.',
  },
  organizationSettings: {
    title: '조직 설정',
    members: '구성원',
    invitations: '초대',
    information: '조직 정보',
    /** 환율 탭(2C 6-4)이다. */
    exchangeRates: {
      tab: '환율',
      title: '조직 환율',
      scope:
        '기본 환율은 새 견적의 기본값이다. 따라서 기본 환율을 바꿔도 저장한 견적과 승인한 예산의 적용 환율은 바뀌지 않는다.',
      noDefault: '기본 환율이 없다. 새 견적은 기준정보 환율을 사용한다.',
      currentDefault: (label: string, note: string) => `현재 기본 환율은 ${label}이다.${note}`,
      staleNote: ' 기준일이 7일보다 오래되었으므로, 새 ECB 환율로 바꿀지 확인한다.',
      publicFailed: '공개 ECB 환율을 불러오지 못했다. 조직 수동 기준만 선택할 수 있다.',
      defaultLabel: '기본 환율',
      none: '기본 환율 없음(기준정보 환율)',
      change: '기본 환율 변경',
      rate: (value: string) => `1 USD = ${value} KRW`,
      option: (provider: string, rate: string, asOf: string, stale: boolean) =>
        `${provider} · ${rate} · 기준일 ${asOf}${stale ? '(7일 초과)' : ''}`,
      addTitle: '수동 기준 추가',
      rateLabel: '1 USD당 KRW',
      asOfLabel: '기준일',
      reasonLabel: '사유',
      add: '수동 기준 추가',
      invalidRate: '환율은 0보다 큰 숫자로 입력한다.',
      invalidDate: (today: string) => `기준일은 오늘(${today}) 이전 날짜로 입력한다.`,
      reasonRequired: '사유를 입력한다.',
      tableLabel: '조직 수동 기준',
      rateColumn: '환율',
      createdAt: '저장 시각',
      freshness: '기준일 경과',
      stale: '7일 초과',
      fresh: '7일 이내',
      empty: '조직 수동 기준이 없다.',
    },
    noAccess: (roles: string) =>
      `조직 설정은 관리자 역할이 있는 구성원만 사용할 수 있다. 현재 역할: ${roles}`,
    lastAdminHint: '다른 구성원에게 관리자 역할을 먼저 부여한다.',
    invalidEmail: '이메일 형식을 확인한다.',
    missingRole: '역할을 하나 이상 선택한다.',
    invitationHint:
      '앱은 초대 메일을 보내지 않는다. 초대받은 사람에게 서비스 주소를 알리고, 초대받은 이메일로 로그인한 뒤 내 계정 화면에서 수락하도록 안내한다.',
  },
  pageHeader: {
    help: '화면 설명',
  },
  baseline: {
    closedApiAll: 'Closed API 전면 사용',
    singleOption: (option: string) => `${option} 전면 사용`,
    custom: '지정한 기준안',
    generic: '기준안',
  },
  skipToMain: '본문으로 이동',
  notFound: {
    title: '요청한 화면을 찾을 수 없다',
    body: '주소가 바뀌었거나 없는 화면이다. 이동 막대에서 화면을 선택하거나 의사결정 요약으로 이동한다.',
    platform:
      '프로젝트, 계정, 조직 설정 화면은 로그인 기능을 설정한 배포에서만 사용할 수 있다. 조회 화면은 로그인 없이 사용할 수 있다.',
    home: '의사결정 요약으로 이동',
  },
  kpi: {
    label: '핵심 지표',
    requiredBudget: '필요 예산',
    /** 요약 화면이 추천 조합 기준으로 계산하면 필요 예산 칸에 계산 기준과 미확정 상태를 표시한다. */
    basisTag: (subject: string) => `${subject} 기준 · 미확정`,
    requiredBudgetNote: (range: string) => `${range} 누적 전망`,
    assumptionRange: (low: string, high: string) => `가정 범위 ${low}~${high}`,
    rangeDriver: (label: string) => `범위를 가장 크게 바꾸는 가정: ${label}`,
    savings: (baseline: string) => `${baseline} 대비`,
    saved: (amount: string) => `${amount} 절감`,
    increased: (amount: string) => `${amount} 증가`,
    noDifference: '차이 없음',
    baselineAmount: (amount: string) => `기준안 ${amount}`,
    perUser: '직원 1인당 월 비용',
    perUserNote: (range: string) => `${range} 평균, 기간 직원 수 기준`,
    perRequest: '요청 1건당 비용',
    perRequestNote: (range: string) => `${range} 평균`,
    budget: '예산 대비',
    budgetMissing: '예산 미입력',
    budgetMissingNote: '예산을 입력하면 비용 전망과 비교한다.',
    budgetNote: (budget: string, rate: string) => `예산 ${budget}보다 ${rate}`,
    budgetUnknown: (budget: string, reason: string) => `예산 ${budget} · ${reason}`,
    budgetSame: (budget: string) => `예산 ${budget}과 같음`,
    higher: (percent: string) => `${percent} 높음`,
    lower: (percent: string) => `${percent} 낮음`,
    enterBudget: '예산 입력',
    differenceEvidence: '차이 근거',
    baselineEvidence: '기준안 합계 근거',
    editBudget: '예산 변경',
    perUserButton: '직원 1인당 월 비용 근거 보기',
    perRequestButton: '요청 1건당 비용 근거 보기',
    budgetButton: '예산 대비 차이 근거 보기',
    perUserTitle: '직원 1인당 월 비용 근거',
    perRequestTitle: '요청 1건당 비용 근거',
    budgetTitle: '예산 대비 차이 근거',
    average: (range: string) => `${range} 평균`,
    cumulative: (range: string) => `${range} 누적`,
  },
  budgetEditor: {
    label: '예산 입력',
    mode: '예산 입력 방식',
    total: '누적 예산',
    periods: '기간별',
    totalField: (currency: string) => `누적 예산(${currency})`,
    periodField: (period: string, currency: string) => `${period} 예산(${currency})`,
    invalid: '0 이상의 숫자를 입력한다.',
    apply: '적용',
    remove: '예산 삭제',
    cancel: '취소',
  },
  // 기간별 비용 차트, 가정별 범위, 비교 조건, 합계 근거의 주어는 기본으로 선택 조합이다. 요약 화면이 추천 조합 기준으로
  // 계산하면 '추천 조합'을 사용한다.
  periodChart: {
    title: (subject = SELECTED_MIX) => `기간별 ${subject} 비용`,
    description: (range: string, subject = SELECTED_MIX) =>
      `${range} 기간별 ${subject} 비용 차트다. 막대는 배포 방식별 비용을 쌓은 값이고, 막대 위에 ${subject} 합계와 기준안 합계를 표시한다.`,
    segment: (period: string, option: string, amount: string) => `${period} · ${option} ${amount}`,
    baseline: (amount: string) => `기준안 ${amount}`,
    baselineUnknown: '기준안 미산정',
    incomplete: '미산정 포함',
    budget: '예산',
    budgetMarker: (period: string, amount: string) => `${period} 예산 ${amount}`,
    evidenceButton: (period: string, subject = SELECTED_MIX) =>
      `${period} ${subject} 비용 근거 보기`,
    evidenceTitle: (period: string, subject = SELECTED_MIX) => `${period} ${subject} 비용 근거`,
    tableCaption: (subject = SELECTED_MIX) => `기간별 ${subject} 비용 구성`,
    periodColumn: '기간',
    totalColumn: (subject = SELECTED_MIX) => `${subject} 합계`,
    baselineColumn: '기준안 합계',
    budgetColumn: '예산',
    evidenceColumn: '근거',
    notSelected: '선택 안 함',
  },
  sensitivity: {
    title: '가정별 누적 비용 범위',
    note: (subject = SELECTED_MIX) =>
      `가정을 낮음 값과 높음 값으로 바꿔 다시 계산한 ${subject} 누적 금액이다. 세로선은 기준 가정의 금액이다.`,
    low: '낮음 값',
    high: '높음 값',
    base: '기준 가정',
    lowValue: (amount: string) => `낮음 값 ${amount}`,
    highValue: (amount: string) => `높음 값 ${amount}`,
    swing: (amount: string) => `변화 폭 ${amount}`,
    changesDecision: '결론 변경',
    unknown: '미산정',
  },
  contextBar: {
    label: '시나리오 정보',
    release: '기준정보',
    priceAsOf: '가격 기준',
    pricingCondition: '단가 조건',
    runId: '계산 실행',
    loading: '시나리오를 불러오는 중이다.',
    unavailable: '시나리오를 준비하지 못했다.',
    pending: '확인하는 중',
    calculating: '계산하는 중',
    failed: (code: string) => `계산할 수 없음(${code})`,
    shareButton: '공유 링크 만들기',
    shareLabel: '공유 링크',
    /** 공유 링크, CSV 내보내기, 시나리오 불러오기의 결과를 알리는 영역의 이름이다. */
    actionStatus: '작업 상태',
    libraryButton: '브라우저 저장·불러오기',
    closeShare: '공유 링크 닫기',
    close: '닫기',
    copied: '공유 링크를 복사했다.',
    copyManually: '공유 링크를 선택해 복사한다.',
    shareFailed: '공유 링크를 만들 수 없다. 입력 값의 길이를 확인한다.',
    shareTooLong:
      '공유 링크가 주소 길이 한도를 넘는다. 시나리오를 저장한 뒤 저장한 시나리오를 공유한다.',
    exportButton: 'CSV 내보내기',
    exportFailed: (code: string) => `CSV 파일을 만들 수 없다(${code}).`,
    workloadSet: '견적 방식',
    workloadSetHint:
      '견적 방식을 바꾸면 업무 조건, 직원 수, 선택 조합, 기준안을 그 방식의 기준값으로 바꾼다.',
    switchFailed: (code: string) => `견적 방식을 바꾸지 못했다(${code}).`,
    /** 기준정보 버전 옆에 표시하는 상태다. 자세한 설명은 선택 칸의 설명(versionHint)으로 알린다. */
    versionStatus: {
      current: '현재 버전',
      newer: '새 가격 버전 있음',
      withdrawn: '철회된 버전',
      unavailable: '목록 조회 실패',
      contract: '계약 가격',
      contract_signed_out: '로그인 필요',
      unlisted: '목록에 없는 버전',
    },
    versionHint: {
      current: '새 견적과 같은 현재 기준정보 버전으로 계산한다.',
      newer: (title: string) =>
        `새 견적의 기본 버전은 ${title}이다. 버전을 바꾸기 전까지 선택한 버전으로 계속 계산한다.`,
      withdrawn: (title: string) =>
        `선택한 버전은 철회되었고, 대체 버전은 ${title}이다. 버전을 바꾸기 전까지 선택한 버전으로 계속 계산한다.`,
      unavailable:
        '버전 목록을 불러오지 못했다. 따라서 버전을 바꿀 수 없고, 현재 버전의 자료로 계속 계산한다.',
      contract: '조직 계약 가격을 적용한 버전으로 계산한다.',
      contractSignedOut:
        '계약 가격은 로그인한 조직 구성원만 사용할 수 있다. 로그인하거나 공개 버전을 선택해야 계산할 수 있다.',
      unlisted: '버전 목록에 없는 버전이다. 선택한 버전의 자료로 계속 계산한다.',
    },
    versionConfirm: {
      label: '기준정보 버전 변경 확인',
      target: (title: string) => `기준정보 버전을 다음 버전으로 바꾼다: ${title}.`,
      unsaved:
        '저장하지 않은 입력이 있다. 버전을 바꾸면 현재 입력을 새 버전의 가격으로 다시 계산한다.',
      reset: (count: number) =>
        `새 버전에 없는 항목 ${count}개가 있다. 따라서 모든 입력을 새 버전의 기본값으로 바꾼다.`,
      contractCleared: '또한 공개 버전을 바꾸면 계약 가격 선택을 해제한다.',
      confirm: '버전 바꾸기',
      cancel: '취소',
    },
    versionChanged: (title: string) => `기준정보 버전을 바꿨다: ${title}`,
    /** 새 가격 버전이 발행되었을 때 문맥 막대에 표시하는 전환 단추다. 누를 때만 기존 확인 절차로 전환한다. */
    newVersionMarker: (title: string) => `새 버전으로 전환: ${title}`,
    /** 새 버전으로 바꿨을 때의 결론 영향이다(2D 6-3). */
    priceImpact: {
      changed: (count: number) => `선택 조합 가격 변경 ${count}건`,
      cumulative: (before: string, after: string) => `누적 ${before} → ${after}`,
      conclusionChanged: '결론 변경 있음',
      conclusionKept: '결론 변경 없음',
      notCalculated: '미산정',
      reset: (count: number) => `중단한 대안 ${count}건 · 전환하면 입력을 다시 만든다`,
    },
    versionChangeFailed: (code: string) => `기준정보 버전을 바꾸지 못했다(${code}).`,
    displayCurrency: '표시 통화',
    displayCurrencyHint:
      '결과 금액을 선택한 통화로 환산해 표시한다. 입력 칸의 금액은 기준정보 통화로 입력한다.',
    exchangeRate: '환율',
    /** 환율 입력 칸의 이름이다. 화면에는 '환율'만 표시하고, 보조 기술에는 통화 쌍을 함께 알린다. */
    exchangeRateName: (to: string, from: string) => `환율 (${to}/${from})`,
    referenceRate: (rate: string, asOf: string) =>
      `기준정보 환율을 적용한다. 기준정보 환율은 ${asOf} 기준 ${rate}이다. 값을 입력하면 입력한 환율을 적용한다.`,
    userRate: (rate: string, asOf: string) =>
      `입력한 환율을 적용한다. 기준정보 환율은 ${asOf} 기준 ${rate}이다. 값을 지우면 기준정보 환율을 적용한다.`,
    referenceRateTag: (asOf: string) => `${asOf} 기준`,
    userRateTag: '사용자 입력',
    rejectedRateTag: '적용하지 않음',
    invalidRate: '환율은 0보다 큰 숫자로 입력한다.',
    /** 환율 기준 선택(2C 6-4)이다. */
    fx: {
      label: '환율 기준',
      rate: (from: string, value: string, to: string) => `1 ${from} = ${value} ${to}`,
      release: (rate: string, asOf: string) => `기준정보 환율 · ${rate} · 기준일 ${asOf}`,
      user: (rate: string) => `직접 입력 · ${rate} · 기준일 없음`,
      revision: (provider: string, rate: string, asOf: string, stale: boolean) =>
        `${provider} · ${rate} · 기준일 ${asOf}${stale ? '(7일 초과)' : ''}`,
      failed: '환율 목록을 불러오지 못했다. 이 견적의 선택은 그대로 유지한다.',
      userNoDate: '직접 입력한 환율은 기준일이 없다.',
      organizationDefault: (label: string) => `조직 기본 환율 · ${label}`,
      stale: (asOf: string) => `선택한 환율의 기준일(${asOf})이 7일보다 오래되었다.`,
      applied: (applied: string, current: string) =>
        `이 견적의 적용 환율은 ${applied}이고, 현재 ECB 환율은 ${current}다.`,
    },
  },
  scenarioLibrary: {
    title: '시나리오 저장·불러오기',
    storageNotice:
      '저장한 시나리오는 이 브라우저에만 보관한다. 다른 브라우저나 기기에서는 볼 수 없고, 브라우저 데이터를 삭제하면 함께 삭제된다.',
    saveTitle: '현재 시나리오 저장',
    nameLabel: '시나리오 이름',
    save: '저장',
    noScenario: '현재 시나리오를 준비하지 못해 저장할 수 없다. 저장한 시나리오는 불러올 수 있다.',
    nameRequired: '시나리오 이름을 입력한다.',
    nameTooLong: (max: number) => `시나리오 이름은 ${max}자 이하로 입력한다.`,
    nameTaken: (name: string) =>
      `'${name}' 이름의 시나리오가 이미 있다. 저장한 시나리오를 현재 시나리오로 바꿀 수 있다.`,
    overwrite: '바꿔 저장',
    cancel: '취소',
    saved: (name: string) => `'${name}' 시나리오를 저장했다.`,
    overwritten: (name: string) => `'${name}' 시나리오를 현재 시나리오로 바꿨다.`,
    invalidScenario:
      '현재 시나리오에 계산할 수 없는 입력이 있어 저장하지 않았다. 입력 오류를 고친 뒤 저장한다.',
    saveUnavailable:
      '브라우저 저장소를 사용할 수 없어 저장하지 않았다. 개인 정보 보호 모드이거나 저장 공간이 부족할 수 있다.',
    saveFailed: (code: string) => `시나리오를 저장하지 못했다(${code}).`,
    listTitle: '저장한 시나리오',
    loadNotice: '불러오면 현재 시나리오를 바꾼다. 현재 시나리오를 보관하려면 먼저 저장한다.',
    listLoading: '저장한 시나리오를 확인하는 중이다.',
    empty: '저장한 시나리오가 없다.',
    corrupt: (count: number) => `읽을 수 없는 저장 항목 ${count}개는 목록에서 제외했다.`,
    listUnavailable:
      '브라우저 저장소를 사용할 수 없어 저장한 시나리오를 표시할 수 없다. 개인 정보 보호 모드이거나 브라우저가 저장소 접근을 차단했을 수 있다.',
    listFailed: (code: string) => `저장한 시나리오를 표시하지 못했다(${code}).`,
    savedAt: (time: string) => `${time} 저장`,
    load: '불러오기',
    delete: '삭제',
    deleteConfirm: (name: string) => `'${name}' 시나리오를 삭제한다. 삭제하면 되돌릴 수 없다.`,
    confirmDelete: '삭제 확인',
    deleted: (name: string) => `'${name}' 시나리오를 삭제했다.`,
    deleteUnavailable: '브라우저 저장소를 사용할 수 없어 삭제하지 않았다.',
    deleteFailed: (code: string) => `시나리오를 삭제하지 못했다(${code}).`,
    notFound:
      '저장한 시나리오를 찾을 수 없다. 다른 곳에서 삭제했을 수 있으므로 목록을 다시 표시했다.',
    loadCorrupt: '저장한 시나리오가 손상되어 불러올 수 없다.',
    loadUnavailable: '브라우저 저장소를 사용할 수 없어 불러오지 않았다.',
    loadInvalid: (code: string) =>
      `지금의 기준정보나 계산 규칙으로 계산할 수 없는 시나리오라 불러오지 않았다(${code}).`,
    loaded: (name: string) => `'${name}' 시나리오를 불러왔다.`,
    unexpected: '작업을 완료하지 못했다. 페이지를 새로 고친 뒤 다시 시도한다.',
  },
  statement: {
    status: {
      recommend: '결론',
      conditional: '조건부 결론',
      comparison_only: '비교 결과',
    } as Readonly<Record<string, string>>,
    budget: (range: string, total: string) => `선택 조합의 ${range} 예상 비용은 ${total}이다.`,
    /** 결론 문장의 주어는 기본으로 선택 조합이다. 요약 화면이 추천 조합 기준으로 계산하면 '추천 조합'을 사용한다. */
    mix: (range: string, total: string, subject = SELECTED_MIX_STATEMENT) =>
      `${subject}의 ${range} 예상 비용은 ${total}이다.`,
    mixWithBaseline: (
      range: string,
      total: string,
      baseline: string,
      difference: string,
      rate: string,
      direction: string,
      subject = SELECTED_MIX_STATEMENT,
    ) =>
      `${subject}의 ${range} 예상 비용은 ${total}이며, ${baseline}보다 ${difference}(${rate}) ${direction}.`,
    savingsLower: (range: string, baseline: string, difference: string, rate: string) =>
      `선택 조합은 ${baseline}보다 ${range} 예상 비용이 ${difference}(${rate}) 낮다.`,
    savingsHigher: (range: string, baseline: string, difference: string, rate: string) =>
      `선택 조합은 ${baseline}보다 ${range} 예상 비용이 ${difference}(${rate}) 높아 비용 절감 기회가 없다.`,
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
      THROUGHPUT_APPROXIMATED: (subjects: string) =>
        `업무 길이와 다른 측정 길이의 처리량으로 계산한 하드웨어 대안: ${subjects}. 실제 처리량은 업무 길이로 측정해 확인해야 한다.`,
      RESPONSE_SPEED_UNCONFIRMED: (subjects: string) =>
        `응답 속도를 확인하지 못한 업무: ${subjects}`,
      SEAT_USAGE_LIMIT: (subjects: string) =>
        `사용량 한도 안의 비용만 산정한 좌석형 대안: ${subjects}. 한도를 넘는 사용량은 추가 비용이 생길 수 있다.`,
      PRICE_UNVERIFIED: () =>
        '가격이 검증 전이다. 공급업체 견적이나 공개 가격표로 가격을 확인해야 결론을 확정할 수 있다.',
      QUALITY_TIER_BELOW_REQUIRED: (subjects: string) =>
        `일부 요청을 요구 등급보다 낮은 모델로 처리하는 업무: ${subjects}. 해당 요청의 품질을 확인해야 한다.`,
    },
    comparabilityIssues: {
      COST_BOUNDARY: '비용 포함 범위',
      PRICING_CONDITION: 'GPU 단가 조건',
      DEMAND_BASIS: '수요 기준',
    } as Readonly<Record<string, string>>,
  },
  recommendedMix: {
    title: '추천 조합',
    description: (range: string) =>
      `업무 조건을 충족하고, 확인이 필요한 조건이 없는 대안 중 ${range} 비용이 가장 낮은 조합이다.`,
    none: '금액을 산정할 수 있는 후보 조합이 없어 추천 조합을 계산하지 못했다.',
    lower: (amount: string) => `선택 조합보다 ${amount} 절감`,
    reconcile: (total: string, amount: string) =>
      `추천 조합을 적용하면 ${total}로, 선택 조합보다 ${amount} 낮다. 위 결론과 필요 예산은 선택 조합 기준이다.`,
    higher: (amount: string) => `선택 조합보다 ${amount} 증가`,
    same: '선택 조합과 같음',
    differenceUnknown: (status: string) => `선택 조합과 비교할 수 없음(${status})`,
    alreadyLowest: '현재 선택 조합이 조건을 충족하는 최저 비용 조합이다.',
    changesLabel: '바뀌는 업무',
    change: (workload: string, from: string, to: string) => `${workload}: ${from} → ${to}`,
    apply: '추천 조합으로 바꾸기',
    applyWhole: '적용: 추천 조합 전체',
    applyRow: '적용',
    applyOne: (workload: string, option: string) => `적용: ${workload} ${option}로 변경`,
    coordinateNote:
      '후보 조합이 많아 업무 순서로 대안을 1개씩 바꿔 찾은 조합이다. 비용이 더 낮은 조합이 있을 수 있다.',
    opportunitiesTitle: '절감 기회',
    wholeRow: '추천 조합 전체 적용',
    saved: (amount: string) => `${amount} 절감`,
    noOpportunities: '업무 1개의 대안만 바꿔 비용을 줄일 수 있는 변경이 없다.',
  },
  summaryPage: {
    /**
     * 요약 화면의 계산 기준 안내다. 추천 조합이 선택 조합보다 저렴하면 추천 조합 기준으로 계산하고, 보고서·저장·승인은
     * 확정한 선택 조합 기준이라는 사실을 함께 안내한다.
     */
    basis: {
      recommendedSubject: '추천 조합',
      recommended: (selectedTotal: string, difference: string) =>
        `추천 조합 기준으로 표시한다(미확정). 보고서·승인 기준인 현재 선택 조합은 ${selectedTotal}로 ${difference} 높다.`,
      selected: (recommendedTotal: string, difference: string) =>
        `현재 선택 조합 기준으로 표시한다. 추천 조합은 ${recommendedTotal}로 ${difference} 낮다.`,
      // 표시 기준은 시나리오를 바꾸지 않는 보기 전환이므로, 검토·발표 보기와 같은 분할 버튼으로 표시한다.
      toggleLabel: '표시 기준',
      recommendedOption: '추천 조합',
      selectedOption: '선택 조합',
      presentation: (selectedTotal: string, difference: string) =>
        `추천 조합 기준(미확정) · 승인 기준인 현재 선택 조합 ${selectedTotal}(${difference} 높음)`,
    },
    applied: (total: string) =>
      `업무별 선택을 바꿨다. 아직 저장하지 않았다. 바꾸기 전 누적 비용은 ${total}이다.`,
    undo: '이전 선택으로 되돌리기',
    unknownTotal: '미산정',
    title: '의사결정 요약',
    description:
      '결론, 추천 조합과 절감 기회, 결론이 달라지는 조건, 비교 조건 점검 결과, 확인이 필요한 가정을 한 화면에 보여준다. 추천 조합이 선택 조합보다 저렴하면 추천 조합 기준(미확정)으로 표시하고, 표시 기준 버튼으로 선택 조합 기준으로 바꿀 수 있다. 보고서와 승인은 선택 조합 기준이다. 결론은 결론 표시 조건을 충족할 때만 표시한다.',
    answerLabel: '결론',
    /** 화면 낭독기의 제목 탐색에 사용하는 영역 제목이다. 화면에는 표시하지 않는다. */
    sections: {
      answer: '결론과 확인 조건',
      alternatives: '개선 대안',
      evidence: '기간별 비용과 가정',
    },
    questions: {
      budget: '필요 예산',
      deployment_mix: '배포 방식 선택',
      savings: '비용 절감 기회',
    } as Readonly<Record<string, string>>,
    viewModeGroup: '보기 방식',
    viewModes: { review: '검토 보기', presentation: '발표 보기' },
    presentation: {
      label: '발표 요약',
      fullscreen: '전체 화면',
      // 발표 보기는 승인 대상, 금액과 범위, 확정 전 조건의 3구역으로 구성한다.
      targets: '승인 대상',
      recommendedTargets: '추천 조합(미확정)',
      approval: '승인 기준(현재 선택 조합)',
      runId: (runId: string) => `계산 실행 ${runId}`,
      difference: '기준안 대비 예상 비용 차이',
    },
    selectionList: '업무별 선택',
    conditionsList: '결론이 유지되는 조건',
    reasonsList: '결론을 표시하지 않는 사유',
    conditionalReasonsList: '조건을 붙인 사유',
    editAssumptions: '가정 변경',
    periodsTable: '기간별 예상 비용',
    periodColumn: '기간',
    periodCostColumn: '기간 비용',
    cumulativeColumn: '누적 비용',
    perUserColumn: '직원 1인당 월 비용',
    perRequestColumn: '요청 1건당 비용',
    budgetColumn: '예산',
    budgetVarianceColumn: '예산 대비',
    loading: '의사결정 요약을 계산하는 중이다.',
    failed: (code: string, message: string) => `요약을 계산할 수 없다(${code}): ${message}`,
  },
  checklist: {
    label: (subject = SELECTED_MIX) => `${subject}의 비교 조건`,
    passedGroup: (count: number) => `통과 ${count}개`,
    state: { ok: '통과', warn: '주의', fail: '불일치' },
    price: (priceAsOf: string, verification: string) => `가격 기준 ${priceAsOf} · ${verification}`,
    priceIssue: '공급업체 견적이나 공개 가격표로 가격을 확인해야 한다.',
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
    hardware: {
      title: '하드웨어 대안별 전환 조건',
      statuses: { met: '충족', not_met: '미충족', unknown: '확인 필요' },
      met: (period: string, usage: string, selfHostCost: string, api: string, apiCost: string) =>
        `${period} 사용량(월 ${usage})에서 측정 곡선 기준 월 비용(${selfHostCost})이 ${api}의 월 비용(${apiCost}) 이하다.`,
      notMet: (period: string, usage: string, selfHostCost: string, api: string, apiCost: string) =>
        `${period} 사용량(월 ${usage})에서 측정 곡선 기준 월 비용(${selfHostCost})이 ${api}의 월 비용(${apiCost})보다 높다.`,
      selfHostUnknown: (reason: string) => `측정 곡선 기준 월 비용을 산정하지 못했다(${reason}).`,
      apiUnknown: (api: string, reason: string) => `${api}의 월 비용을 산정하지 못했다(${reason}).`,
      measured: (throughput: string, approximated: boolean) =>
        `측정 곡선의 처리량은 GPU당 월 ${throughput}${approximated ? '(근사값)' : ''}이다.`,
      measuredUnknown: '측정 범위 밖 운영점이 있어 측정 곡선의 처리량을 산정하지 못했다.',
      threshold: (threshold: string) => `전환 기준은 GPU당 월 ${threshold} 이상이다.`,
    },
  },
  totalsEvidence: {
    selectedTitle: (subject = SELECTED_MIX) => `${subject} 합계 근거`,
    baselineTitle: '기준안 합계 근거',
    differenceTitle: '기준안 대비 차이 근거',
    differenceNote: (subject = SELECTED_MIX) => `차이 = ${subject} 누적 금액 − 기준안 누적 금액`,
    optionPeriod: (period: string, option: string) => `${period} · ${option}`,
    selectedCumulative: (range: string, subject = SELECTED_MIX) => `${subject} ${range}`,
    baselineCumulative: (range: string) => `기준안 ${range}`,
    selectedButton: (subject = SELECTED_MIX) => `${subject} 합계 근거 보기`,
    baselineButton: '기준안 합계 근거 보기',
    differenceButton: '기준안 대비 차이 근거 보기',
    periodsButton: (subject = SELECTED_MIX) => `${subject} 기간별 비용 근거 보기`,
  },
  experimentEvidence: {
    baseTitle: '기준 시나리오 합계 근거',
    baseButton: '기준 시나리오 합계 근거 보기',
    combinedTitle: '모든 실험 적용 합계 근거',
    combinedButton: '모든 실험 적용 합계 근거 보기',
    differenceTitle: '결합 차이 근거',
    differenceButton: '결합 차이 근거 보기',
    differenceNote: '결합 차이 = 모든 실험 적용 누적 금액 − 기준 시나리오 누적 금액',
    overlapTitle: '실험 간 중복 효과 근거',
    overlapButton: '실험 간 중복 효과 근거 보기',
    synergyTitle: '실험 간 상승 효과 근거',
    synergyButton: '실험 간 상승 효과 근거 보기',
    overlapNote:
      '중복 효과 = 결합 차이 − 실험별 차이 합계이고, 실험별 차이 = 실험 적용 누적 금액 − 기준 시나리오 누적 금액이다. 값이 음수이면 결합 절감액이 실험별 절감액의 합보다 크므로 상승 효과로 표시한다.',
    sumTitle: '실험별 차이 합계 근거',
    sumButton: '실험별 차이 합계 근거 보기',
    sumNote:
      '실험별 차이 합계는 실험마다 (실험 적용 누적 금액 − 기준 시나리오 누적 금액)을 더한 값이다. 실제로 계산한 시나리오가 아니다.',
    experimentTitle: (name: string) => `${name} 실험 결과 근거`,
    experimentButton: (name: string) => `${name} 실험 결과 근거 보기`,
    experimentNote: '차이 = 실험 적용 누적 금액 − 기준 시나리오 누적 금액',
    workloadTitle: (name: string) => `${name} 실험별 금액 근거`,
    workloadButton: (name: string) => `${name} 실험별 금액 근거 보기`,
    workloadNote:
      '업무 누적 금액은 기간별 금액의 합이다. 실험별 차이 = 실험을 적용한 업무 누적 금액 − 기준 시나리오의 업무 누적 금액이다.',
    baseCumulative: (range: string) => `기준 시나리오 ${range}`,
    combinedCumulative: (range: string) => `모든 실험 적용 ${range}`,
    experimentCumulative: (name: string, range: string) => `${name} 실험 적용 ${range}`,
    workloadPeriod: (scenario: string, period: string, option: string) =>
      `${scenario} · ${period} · ${option}`,
    routed: (option: string) => `${option}(나눈 요청)`,
    baseScenario: '기준 시나리오',
    combinedScenario: '모든 실험 적용',
  },
  assumptions: {
    label: '확인이 필요한 가정',
    assumptionColumn: '가정',
    noteColumn: '설명',
    lowColumn: '낮음 값',
    highColumn: '높음 값',
    swingColumn: '변화 폭',
    decisionColumn: '배포 방식 결론 변경',
    decisions: { changes: '변경', keeps: '변경 없음', undetermined: '판단할 수 없음' },
    formula: (subject = SELECTED_MIX) =>
      `변화 폭은 가정을 낮음, 기준, 높음 값으로 바꿔 다시 계산한 ${subject} 누적 금액 중 가장 큰 값과 가장 작은 값의 차이다.`,
    source: (ref: string) => `원본 위치 ${ref}`,
    swing: (amount: string) => `변화 폭 ${amount}`,
    range: (low: string, high: string) => `낮음 ${low} · 높음 ${high}`,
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
  crossoverPage: {
    title: '사용량별 전환 지점',
    description:
      '월 토큰 사용량에 따라 같은 품질 등급의 API 대안과 자체 운영(GPU 임대) 대안의 월 비용을 비교한다. 월 비용이 역전되는 사용량과 결론이 달라지는 GPU 처리량을 함께 보여준다.',
    loading: '전환 지점을 계산하는 중이다.',
    failed: (code: string, message: string) => `전환 지점을 계산할 수 없다(${code}): ${message}`,
    status: '분석 상태',
    calculating: '다시 계산하는 중이다.',
    invalid: '입력 오류가 있어 이전 입력 기준 결과를 표시한다.',
    controls: '분석 조건',
    selfHostLabel: '자체 운영 대안',
    selfHostHint: 'GPU 임대 대안만 고를 수 있다. 같은 품질 등급의 API 대안과 비교한다.',
    usageLabel: '월 토큰 사용량',
    usageReadout: (tokens: string) => `${tokens}/월`,
    usagePresets: '연차 사용량',
    presetButton: (label: string, tokens: string) => `${label} ${tokens}`,
    throughputLabel: 'GPU당 월 처리량(B 토큰)',
    throughputHint: '값을 바꾸면 추정값으로 계산한다. 측정값은 아래 측정값 가져오기에서 적용한다.',
    throughputHintWithCurve:
      '처리량 곡선을 적용한 상태에서 이 값은 응답 속도 목표가 없는 업무에 적용한다. 값을 바꾸면 곡선 대신 이 값을 모든 업무에 추정값으로 적용한다.',
    throughputHintHardware:
      '하드웨어 대안은 업무별 측정 곡선으로 GPU 수를 산정하므로, 하드웨어 대안에는 GPU당 월 처리량 입력값을 적용하지 않는다.',
    operatingCostLabel: '운영 고정비(월, USD)',
    operatingCostHint:
      '자체 운영에 더하는 인력비와 소프트웨어비의 월 합계다. 기본값은 기준정보의 운영비다.',
    reset: '조작 값 되돌리기',
    verdict: '비교 결과',
    lowest: '가장 낮음',
    gpuCount: (count: string) => `GPU ${count}개`,
    evidenceButton: (name: string) => `${name} 월 비용 근거 보기`,
    evidenceTitle: (name: string) => `${name} 월 비용 근거`,
    evidenceSection: (tokens: string) => `월 ${tokens} 사용량의 월 비용`,
    excluded: '순위에서 제외',
    analysisRecord: (runId: string) => `분석 조건을 반영한 계산 실행 ${runId}`,
    responseTargets: '응답 속도 목표',
    responseTargetItem: (name: string, speed: string) => `${name} ${speed} 토큰/초`,
    responseTargetsNone:
      '응답 속도 목표가 있는 업무가 없다. 업무별 조합 화면의 계산 조건에서 정할 수 있다.',
    responseTargetsHint: '처리량 곡선에서 목표 응답 속도의 처리량으로 GPU 수를 산정한다.',
    responseTargetsMeasured: '업무별 측정 곡선에서 목표 응답 속도의 처리량으로 GPU 수를 산정한다.',
    responseTargetsNoCurve:
      '처리량 곡선이 없어 목표 응답 속도를 반영하지 못했다. 측정값을 가져와 곡선을 적용한다.',
    responseTargetsCurveReplaced:
      '분석 조건의 처리량 값이 처리량 곡선을 대체해 목표 응답 속도를 반영하지 못했다. 되돌리기를 선택하면 곡선을 다시 사용한다.',
  },
  hardwarePage: {
    title: 'GPU 하드웨어 비교',
    description:
      '모델과 업무 조건을 정하면, SemiAnalysis InferenceX™의 측정 곡선으로 하드웨어별 GPU당 처리량과 비용을 비교한다. 필요 GPU 수와 월 비용은 그래프의 운영점에서 읽은 값이다.',
    loading: '하드웨어 비교를 계산하는 중이다.',
    failed: (code: string, message: string) =>
      `하드웨어 비교를 계산할 수 없다(${code}): ${message}`,
    status: '비교 상태',
    calculating: '다시 계산하는 중이다.',
    invalid: '입력 오류가 있어 이전 입력 기준 결과를 표시한다.',
    axisX: '사용자당 응답 속도(토큰/초)',
    metrics: {
      throughput: 'GPU당 처리량',
      costPerMillion: '1M 토큰당 비용',
      tokensPerDollar: '$1당 토큰',
    },
    axisY: {
      throughput: 'GPU당 처리량(토큰/초)',
      costPerMillion: '1M 토큰당 GPU 비용(USD, 가동률 100%)',
      tokensPerDollar: '$1당 토큰(가동률 100%)',
    },
    tooltipValue: {
      throughput: (value: string) => `GPU당 ${value}토큰/초`,
      costPerMillion: (value: string) => `1M 토큰당 ${value}`,
      tokensPerDollar: (value: string) => `$1당 ${value}토큰`,
    },
    speed: (value: string) => `${value}토큰/초`,
    concurrency: (count: number) => `동시 사용자 ${count}명`,
    measuredAt: (date: string) => `측정일 ${date}`,
    measurementSource: (name: string, date: string) => `측정 출처: ${name} · ${date} 조회`,
    priceSource: (text: string) => `가격 출처: ${text}`,
    priceSourceNone: '가격 출처: 없음(가격 입력 필요)',
    measurementRow: (name: string) => `측정 출처: ${name}`,
    estimateRow: (label: string) => `처리량 출처: ${label}(공개 벤치마크 측정 없음)`,
    disaggregated: '분리 구성',
    operatingPointMark: (value: string) => `운영점 ${value}`,
    noMeasurement: '측정 없음',
    rangeItem: (from: string, to: string, name: string) => `${from}~${to} ${name}`,
    crossing: (value: string, from: string, to: string) => `${value}토큰/초에서 ${from} → ${to}`,
    summary: (
      metric: string,
      count: number,
      ranges: string,
      envelope: string | undefined,
      operatingPoint: string,
    ) =>
      [
        `${metric} 곡선 ${count}개다.`,
        count > 0 ? `측정 범위는 ${ranges}토큰/초다.` : '',
        envelope === undefined
          ? '가격을 적용한 측정 하드웨어가 없어 구간별 최저 비용을 계산하지 않았다.'
          : `구간별 최저 비용은 ${envelope}이다.`,
        `운영점은 ${operatingPoint}토큰/초다.`,
      ]
        .filter((sentence) => sentence !== '')
        .join(' '),
    rangeOf: (name: string, from: string, to: string) => `${name} ${from}~${to}`,
    conditions: '비교 조건',
    conditionSummary: (model: string, precision: string, scenario: string) =>
      `선택 조건: ${model} · ${precision} · ${scenario}`,
    conclusion: {
      label: '비교 결론',
      apiLower: (api: string, hardware: string, difference: string) =>
        `이 조건에서는 ${api}의 월 비용이 가장 낮다. 가장 낮은 측정 하드웨어 ${hardware}보다 월 ${difference} 낮다.`,
      hardwareLower: (hardware: string, api: string, difference: string) =>
        `이 조건에서는 측정 하드웨어 ${hardware}의 월 비용이 가장 낮다. 같은 등급 API ${api}보다 월 ${difference} 낮다.`,
      same: (hardware: string, api: string) =>
        `이 조건에서는 측정 하드웨어 ${hardware}의 월 비용과 같은 등급 API ${api}의 월 비용이 같다.`,
    },
    measuredList: '측정 곡선 하드웨어의 월 비용 순서',
    estimatedHeading: '추정값 대안',
    estimatedNote:
      '측정 곡선이 없어 추정 처리량으로 계산했으므로, 측정 하드웨어의 순위에 포함하지 않는다.',
    workloadLabel: '대상 업무',
    workloadOption: (name: string, tokens: string) => `${name} (${tokens}/월)`,
    modelLabel: '모델',
    modelOption: (name: string, tier: string) => `${name} · ${tier}`,
    scenarioLabel: '측정 길이',
    scenarioAutoOption: '업무 길이에 가장 가까운 길이',
    scenarioMatch: (input: string, output: string, id: string, approximated: boolean) =>
      `업무 길이 ${input}·${output}토큰에 가장 가까운 ${id}${approximated ? ' · 근사값' : ''}`,
    scenarioChosen: (input: string, output: string, id: string, approximated: boolean) =>
      `업무 길이 ${input}·${output}토큰, 측정 길이 ${id}${approximated ? ' · 근사값' : ''}`,
    precisionLabel: '정밀도',
    priceRegionLabel: '가격 지역',
    priceRegionOptions: {
      default: '기본(미국 중심)',
      asia: '아시아(서울·도쿄·싱가포르)',
    },
    priceRegionNote: {
      default: '기본 가격은 가격 목록의 공개 온디맨드 중앙값이며, 대부분 미국 지역 가격이다.',
      asia: '기본 가격은 서울·도쿄·싱가포르 지역과 모든 지역 공통 가격(OCI)의 공개 온디맨드 중앙값이다. 해당 가격이 없는 하드웨어는 가격을 입력해야 한다.',
    },
    asiaCities: { seoul: '서울', tokyo: '도쿄', singapore: '싱가포르' },
    operatingPointLabel: '운영점(토큰/초)',
    operatingPointSlider: '운영점 조절',
    operatingPointSource: {
      input: '직접 정한 운영점이다.',
      workload_target: '업무의 응답 속도 목표다.',
      common_range: '모든 하드웨어의 측정 범위에 포함되는 가장 낮은 응답 속도다.',
      default: '측정 범위의 공통 구간이 없어 기본 운영점을 사용한다.',
    },
    usageLine: (tokens: string, utilization: string, headroom: string, cost: string) =>
      `월 ${tokens} · 가동률 ${utilization} · 여유율 ${headroom} · 운영 고정비 ${cost}/월`,
    panel: 'GPU 하드웨어 곡선',
    metricGroup: '세로축 지표',
    resetZoom: '원래 크기로 보기',
    chartLoading: '그래프를 불러오는 중이다.',
    chartFailed: '그래프를 불러오지 못했다. 운영점 값과 구간별 최저 비용은 계속 확인할 수 있다.',
    chartHint:
      '그래프를 누르면, 운영점을 누른 위치의 응답 속도로 이동한다. 하드웨어 이름 버튼을 누르면, 곡선을 숨기거나 다시 표시한다.',
    chartLabel: '하드웨어별 곡선 그래프',
    legendGroup: '그래프에 표시할 하드웨어',
    unpriced: (names: string) => `가격이 없어 비용 곡선에서 제외한 하드웨어: ${names}`,
    estimateOnly: (names: string) => `측정 곡선 없이 추정 처리량으로 계산한 하드웨어: ${names}`,
    envelope: '응답 속도 구간별 최저 비용',
    envelopeMark: '최저 비용',
    envelopeDescription: (from: string, to: string, name: string) =>
      `${from}~${to}토큰/초 최저 비용: ${name}`,
    envelopeBasis: '색 띠는 월 총비용 기준이며, 세로축 지표와 관계없다.',
    envelopeNone: '가격을 적용한 측정 하드웨어가 없어 구간별 최저 비용을 계산하지 않았다.',
    crossings: '최저 비용 하드웨어가 바뀌는 응답 속도',
    values: (point: string) => `운영점 ${point}토큰/초에서 읽은 값`,
    apiBaseline: (name: string, cost: string) =>
      `같은 등급 API 중 가장 낮은 월 비용: ${name} ${cost}/월`,
    apiBaselineNone: '같은 등급의 API 대안이 없다.',
    gpuCount: (count: string) => `GPU ${count}개`,
    rentalUnit: (unit: string) => `${unit}개 단위 임대`,
    perMonth: (amount: string) => `${amount}/월`,
    throughputAt: (value: string) => `GPU당 ${value}토큰/초`,
    estimateThroughput: (value: string) => `GPU당 월 ${value}토큰(추정)`,
    chips: {
      approximated: '근사값',
      estimate: '추정 처리량',
      priceRequired: '가격 입력 필요',
      reference: '참고 추정가 기준',
      interpolated: '보간값',
    },
    outOfRange: (from: string, to: string) => `측정 범위 밖(${from}~${to}토큰/초)`,
    noPrice: '가격 설정에서 조직 견적을 입력하거나 참고 추정가를 적용하면, 월 비용을 계산한다.',
    priceSettings: '가격과 임대 단위',
    priceLabel: (name: string) => `${name} 가격`,
    priceDefault: '가격 목록 기본값(공개 온디맨드 중앙값)',
    priceOption: (
      provider: string,
      product: string,
      condition: string,
      hourly: string,
      city?: string,
    ) =>
      `${provider} ${product}${city === undefined ? '' : ` · ${city}`} · ${condition} · ${hourly}/GPU·시간`,
    orgQuoteLabel: (name: string) => `${name} 조직 견적(USD/GPU·시간)`,
    useReferenceLabel: (name: string) => `${name} 참고 추정가 적용`,
    rentalUnitLabel: (name: string) => `${name} 임대 단위`,
    rentalUnitDefault: '가격에 맞는 단위',
    curveLabel: (name: string) => `${name} 측정 구성`,
    curveDefault: '운영점에서 처리량이 가장 높은 구성',
    evidenceButton: (name: string) => `${name} 운영점 값 근거 보기`,
    evidenceShort: '근거 보기',
    evidenceTitle: (name: string) => `${name} 운영점 값 근거`,
    evidenceSection: (point: string) => `운영점 ${point}토큰/초의 월 비용`,
    sourcesHeading: '측정과 가격 출처',
    measuredConfig: (config: string, precision: string, date: string) =>
      `측정 구성: ${config} · ${precision} · 측정일 ${date}`,
    runLink: '측정 실행 기록',
    lengthNote: (workload: string, measured: string) =>
      `업무 길이 ${workload}토큰과 측정 길이 ${measured}가 달라 가장 가까운 시나리오의 측정값을 사용했다.`,
    priceLink: '가격 출처',
    // 공개 발행 릴리스의 스냅숏 ID는 'release-<릴리스 ID>'이고, 날짜는 릴리스의 발행일이다(2C 5-7).
    sourceLine: (name: string, date: string, snapshotId: string) =>
      snapshotId.startsWith('release-')
        ? `${name} · ${date} 발행 · 공개 발행 버전 ${snapshotId.slice('release-'.length)}`
        : `${name} · ${date} 조회 · 스냅숏 ${snapshotId}`,
    metricNote:
      '응답 속도는 평균 사용자당 초당 토큰이고, 처리량은 GPU 1개의 초당 토큰(입력·출력 합계)이다. 첫 토큰 지연과 꼬리 지연(p99)은 측정 곡선에 포함하지 않으므로, 이 화면의 비교에 반영하지 않는다.',
    priceCatalogLine: (catalogId: string, note: string) => `가격 목록 ${catalogId}: ${note}`,
    apply: '조합에 적용',
    applyLabel: (hardware: string, workload: string) =>
      `${hardware} 하드웨어를 ${workload} 업무의 조합에 적용`,
    applyStatus: '하드웨어 적용 결과',
    applied: (option: string, workload: string, point: string) =>
      `${option} 대안을 ${workload} 업무에 적용했다. 운영점 ${point}토큰/초, 가격, 임대 단위를 시나리오에 저장했다.`,
    appliedAtTarget: (option: string, workload: string, point: string) =>
      `${option} 대안을 ${workload} 업무에 적용했다. 업무의 응답 속도 목표가 있으므로, 목표 응답 속도 ${point}토큰/초를 운영점으로 저장했고, 가격과 임대 단위도 시나리오에 저장했다.`,
    pricingConditionMismatch: (price: string, scenario: string) =>
      `가격의 단가 조건(${price})이 시나리오의 단가 조건(${scenario})과 다르다. 따라서 추천 조합과 절감 기회는 적용한 대안을 후보로 사용하지 않고, 적용한 대안을 단가 조건이 다른 GPU 임대 대안과 함께 선택하면, 요약은 결론 대신 비교만 표시한다. 같은 단가 조건의 가격 항목을 선택하거나 조직 견적을 입력하면, 단가 조건을 맞출 수 있다.`,
    pricingConditionNotice: '단가 조건 안내',
    appliedLink: '업무별 조합에서 확인',
    applyFailed: (reason: string) => `조합에 적용하지 못했다: ${reason}`,
    applyDismiss: '닫기',
  },
  throughputBanner: {
    label: '처리량 출처',
    estimated: (tokens: string) => `GPU당 월 처리량 ${tokens}은 추정값이다.`,
    estimatedDetail:
      '측정 근거가 없다. 전환 지점과 처리량 임계값은 이 가정에 따라 달라지므로 측정값을 가져와 확인한다.',
    sourceRef: (ref: string) => `기준정보 위치 ${ref}`,
    measured: (tokens: string) => `GPU당 월 처리량 ${tokens}은 측정값이다.`,
    measuredSource: (source: string, measuredAt: string) => `출처 ${source} · 측정일 ${measuredAt}`,
    measuredCurve: (count: string, speed: string) =>
      `응답 속도별 처리량 곡선(측정점 ${count}개, 최대 응답 속도 ${speed} 토큰/초)을 적용했다.`,
    notRecorded: '기록 없음',
    hardwareMeasured: (tokens: string, approximated: boolean) =>
      `측정 곡선의 GPU당 월 처리량은 ${tokens}${approximated ? '(근사값)' : ''}이다.`,
    hardwareUnknown: '측정 곡선의 처리량을 산정하지 못했다.',
    hardwareDetail: (source: string) =>
      `선택한 하드웨어 대안은 ${source}의 업무별 측정 곡선으로 GPU 수를 산정한다.`,
    hardwareUnknownDetail:
      '측정 범위 밖 운영점이 있다. GPU 하드웨어 비교 화면에서 측정 범위 안의 운영점으로 하드웨어 대안을 다시 적용한다.',
  },
  chart: {
    title: '월 토큰 사용량에 따른 대안별 월 비용',
    viewToggle: '차트 보기 방식',
    chartView: '차트',
    tableView: '표',
    legend: '범례',
    description: (usage: string) =>
      `월 토큰 사용량(가로축, 로그 척도)에 따른 대안별 월 비용(세로축, 로그 척도) 차트다. 선택 사용량은 월 ${usage}이다.`,
    yAxis: '월 비용(로그 척도)',
    xAxis: '월 토큰 사용량(로그 척도)',
    usageMarker: (tokens: string) => `선택 ${tokens}`,
    crossoverMarker: (tokens: string) => `전환 ${tokens}`,
    tableCaption: '사용량별 월 비용',
    tokensColumn: '월 토큰 사용량',
  },
  throughputImport: {
    heading: '처리량 측정값 가져오기',
    description:
      'GPU 처리량 측정 결과(CSV)를 가져와 처리량 가정 대신 적용한다. 적용한 측정값은 모든 화면의 계산에 쓴다.',
    fileLabel: '측정값 CSV 파일',
    chooseFile: '파일 선택',
    noFile: '선택한 파일 없음',
    columnsHint:
      '열: 모델, 하드웨어, 응답 속도(사용자당 초당 토큰), GPU당 처리량(GPU 1개의 초당 토큰), 출처, 측정일(YYYY-MM-DD). 영문 머리글 model, hardware, interactivity, tokens_per_second_per_gpu, source, measured_at도 읽는다.',
    conversionHint: (utilization: string, sourceRef: string) =>
      `GPU당 처리량에 가동률 ${utilization}${sourceRef}를 적용해 GPU당 월 처리량으로 바꾼다.`,
    reading: '파일을 읽는 중이다.',
    unreadable: '파일을 읽지 못했다. 파일을 다시 고른다.',
    tableCaption: '가져온 측정값',
    columns: {
      row: '행',
      model: '모델',
      hardware: '하드웨어',
      interactivity: '응답 속도(사용자당 초당 토큰)',
      perSecond: 'GPU당 처리량(초당 토큰)',
      perMonth: 'GPU당 월 처리량',
      source: '출처',
      measuredAt: '측정일',
      curve: '곡선',
    },
    usedInCurve: '사용',
    excludedFromCurve: '제외',
    notInCurve: '곡선 없음',
    curvesLabel: '처리량 곡선',
    curvesHint:
      '같은 모델, 하드웨어, 출처의 측정값을 곡선 하나로 묶는다. 응답 속도가 같거나 더 빠른 측정값의 처리량이 같거나 높으면, 그 측정값으로 같은 목표를 처리할 수 있으므로 곡선에서 제외한다.',
    curveName: (model: string, hardware: string, source: string) =>
      `${model} · ${hardware} · ${source}`,
    curvePoints: (count: string) => `측정점 ${count}개`,
    curveExcluded: (count: string, rows: string) => `제외 ${count}개(${rows}행)`,
    curveRange: (low: string, high: string) => `응답 속도 ${low}~${high} 토큰/초`,
    curveSingle: (speed: string) => `응답 속도 ${speed} 토큰/초 이하`,
    curveThroughput: (slowest: string, fastest: string) =>
      `GPU당 월 처리량 ${slowest}~${fastest} 토큰`,
    apply: '곡선 적용',
    applied: '적용함',
    applyLabel: (name: string) => `${name} 곡선 적용`,
    clear: '측정값 해제',
    errorsLabel: '가져오지 못한 행',
    rowError: (row: string, field: string, message: string) => `${row}행 ${field}: ${message}`,
    rowErrorWithoutField: (row: string, message: string) => `${row}행: ${message}`,
    empty: '가져온 측정값이 없다.',
    failed: (code: string, detail: string) => `측정값 파일을 읽을 수 없다(${code}): ${detail}`,
    fields: {
      model: '모델',
      hardware: '하드웨어',
      interactivity: '응답 속도',
      tokensPerSecondPerGpu: 'GPU당 처리량',
      source: '출처',
      measuredAt: '측정일',
    } as Readonly<Record<string, string>>,
    missingColumn: (field: string) => `${field} 열이 없다`,
    duplicateColumn: (field: string) => `${field} 열이 두 번 이상 있다`,
    unterminatedQuote: (row: string) => `${row}행에 닫히지 않은 따옴표가 있다`,
    fileIssues: {
      EMPTY_FILE: '머리글과 측정값이 없다',
      FILE_TOO_LARGE: '1MB 이하의 파일만 읽는다',
      TOO_MANY_ROWS: '측정값은 1,000행까지 읽는다',
    } as Readonly<Record<string, string>>,
  },
  experimentsPage: {
    title: '비용 절감 실험',
    description:
      '현재 선택 조합의 복사본에 비용 절감 실험을 적용해 다시 계산한다. 실험별 절감액과 모든 실험을 함께 적용한 결합 결과를 비교하고, 실험 간 중복 효과를 확인한다. 실험 값의 기본값은 없으므로 켠 실험에 값을 입력해야 계산한다. 실험 설정은 공유 링크에 함께 기록하며, 다른 화면의 계산에는 사용하지 않는다.',
    loading: '비용 절감 실험을 계산하는 중이다.',
    failed: (code: string, message: string) =>
      `비용 절감 실험을 계산할 수 없다(${code}): ${message}`,
    status: '계산 상태',
    calculating: '다시 계산하는 중이다.',
    invalid: '입력 오류가 있어 이전 입력 기준 결과를 표시한다.',
    totals: '실험 결과 요약',
    base: '기준 시나리오',
    baseNote: (range: string) => `현재 선택 조합의 ${range} 누적 비용이다.`,
    combined: '모든 실험 적용',
    combinedNote: (count: string) => `계산한 실험 ${count}개를 함께 적용해 다시 계산했다.`,
    none: '계산한 실험 없음',
    noneNote: '실험을 켜고 값을 입력하면 계산한다.',
    pending: '계산 전',
    difference: '결합 차이',
    differenceNote: (rate: string) => `기준 시나리오 대비 ${rate}`,
    overlap: '실험 간 중복 효과',
    synergy: '실험 간 상승 효과',
    overlapNote: (sum: string, combined: string) =>
      `실험별 차이의 합계는 ${sum}이고, 결합 차이는 ${combined}이다. 실험별 차이를 더해 결합 결과로 쓰지 않는다.`,
    overlapNone: '실험이 두 개 이상이면 계산한다.',
    record: (runId: string) => `실험 설정을 반영한 계산 실행 ${runId}`,
  },
  experiments: {
    settings: '실험 설정',
    settingsHint:
      '실험 값의 기본값은 없다. 켠 실험에 값을 입력하면 계산한다. 입력 칸의 회색 값은 예시이며 계산에 사용하지 않는다.',
    effects: '실험 효과',
    names: {
      model_routing: '모델 구성',
      context_reduction: '컨텍스트 조정',
      prompt_caching: '캐시 사용',
      batch_processing: '배치 처리',
      commitment: '약정 조건',
      gpu_operations: 'GPU 운영 조건',
    } as Readonly<Record<string, string>>,
    descriptions: {
      model_routing:
        '요청 중 상위 모델 비중만 현재 대안으로 처리하고, 나머지 요청은 품질 등급이 낮은 대안으로 처리한다.',
      context_reduction: '요청당 입력 토큰을 줄인다. 출력 토큰은 유지한다.',
      prompt_caching:
        '입력 토큰의 일부를 프롬프트 캐시에서 읽거나 캐시에 쓴다. 캐시 단가가 있는 API 대안에만 적용한다.',
      batch_processing:
        '요청의 일부를 배치로 처리해 배치 할인을 적용한다. 응답 속도 목표가 없는 자동 실행 업무에만 적용한다.',
      commitment:
        'GPU 임대 대안의 단가 조건과 좌석형 구독의 결제 방식을 바꾼다. 약정 기간을 함께 확인한다.',
      gpu_operations: 'GPU 가동률과 여유율을 바꿔 필요한 GPU 수를 다시 계산한다.',
    } as Readonly<Record<string, string>>,
    toggle: (name: string) => `${name} 실험 켜기`,
    statuses: {
      disabled: '꺼짐',
      needs_input: '입력 필요',
      invalid: '입력 오류',
      ready: '계산함',
      unavailable: '적용할 업무 없음',
    } as Readonly<Record<string, string>>,
    fields: {
      routedOptionId: '하위 대안',
      topShare: '상위 모델 비중(%)',
      reduction: '입력 토큰 감소율(%)',
      readShare: '캐시 읽기 비중(%)',
      writeShare: '캐시 쓰기 비중(%)',
      share: '배치 처리 비중(%)',
      pricingCondition: '새 단가 조건',
      utilization: '목표 가동률(%)',
      headroomFactor: '여유율(배)',
      workloadIds: '적용 업무',
    } as Readonly<Record<string, string>>,
    examplePlaceholder: (value: string) => `예: ${value}`,
    applyExamples: '예시 값으로 계산',
    exampleBadge: '예시 값',
    exampleBadgeNote: '예시 값으로 계산한 결과다. 조직의 실제 값을 입력해야 한다.',
    routedPlaceholder: '하위 대안 선택',
    routedOption: (name: string, tier: string) => `${name}(${tier} 등급)`,
    routedHint: '현재 대안보다 품질 등급이 낮은 API 또는 GPU 대안을 고른다.',
    topShareHint:
      '현재 대안으로 처리하는 요청 비중이다. 나머지 요청은 하위 대안이 처리한다. 또한 현재 대안을 계속 선택한 것으로 계산하므로, 비중이 0%여도 현재 대안의 고정비는 유지한다.',
    cachingHint:
      '캐시 쓰기 단가는 기준정보에 기록한 단가(예: 5분 캐시)를 사용한다. 캐시 유효 기간, 최소 길이, 저장 비용은 공급업체마다 다르므로 도입 전에 확인해야 한다.',
    batchHint:
      '배치 처리는 결과를 받기까지 시간이 걸린다(예: 최대 24시간). 따라서 도입 전에 업무의 처리 기한을 확인해야 한다.',
    pricingPlaceholder: '단가 조건 선택',
    currentPricing: (label: string) => `${label}(현재)`,
    commitmentHint: '1년 이상 약정이면 좌석형 구독에 연 결제 단가를 적용한다.',
    utilizationHint: (base: string, sourceRef: string) =>
      `기준 가동률 ${base}${sourceRef}. 처리량을 목표 가동률 ÷ 기준 가동률의 비율로 바꾸고 추정값으로 표시한다.`,
    headroomHint: (base: string, sourceRef: string) =>
      `기준 여유율 ${base}배${sourceRef}. 필요 GPU 수는 월 토큰 × 여유율 ÷ GPU당 월 처리량을 올림한 값이다.`,
    sourceRef: (ref: string) => `(${ref})`,
    gpuHint: '가동률과 여유율 중 하나 이상을 입력한다.',
    workloadsHint: '적용할 수 없는 업무는 사유를 표시하고 고를 수 없다.',
    noApplicable: '현재 선택 조합에는 이 실험을 적용할 수 있는 업무가 없다.',
    applicableTo: (names: string) => `적용할 수 있는 업무: ${names}`,
    missing: (labels: string) => `입력할 값: ${labels}`,
    outcome: (difference: string, rate: string) => `기준 대비 ${difference}(${rate})`,
    scope: (applied: string, skipped: string) => `적용 업무 ${applied}개 · 제외 업무 ${skipped}개`,
    routedOnly: (reason: string) => `나눈 요청에만 적용(원래 요청: ${reason})`,
    skipReasons: {
      SEAT_OPTION: '좌석형 대안 선택',
      GPU_OPTION: 'GPU 대안 선택',
      API_OPTION: 'API 대안 선택',
      PURCHASE_OPTION: 'GPU 구매 대안 선택',
      HARDWARE_OPTION: '입력한 가격 1개만 있는 하드웨어 대안 선택',
      NO_CACHE_PRICING: '캐시 단가 없음',
      NO_BATCH_PRICING: '배치 할인율 없음',
      INTERACTIVE_WORKLOAD: '사람이 응답을 기다리는 업무',
      RESPONSE_TARGET: '응답 속도 목표 있음',
      SAME_OPTION: '하위 대안과 같은 대안 선택',
      NOT_LOWER_TIER: '하위 대안의 품질 등급이 낮지 않음',
      ROUTED_OPTION_INELIGIBLE: '하위 대안이 업무 조건 미충족',
    } as Readonly<Record<string, string>>,
    violations: {
      DATA_CONSTRAINT: '자체 관리 환경 필요',
      RESPONSE_SPEED_INSUFFICIENT: '응답 속도 부족',
      USAGE_MODE_UNSUPPORTED: '자동 실행 업무에 적용 불가',
      TIER_INSUFFICIENT: '모델 등급 부족',
      WORKLOAD_CURVE_MISSING: '측정 곡선을 적용하지 않은 업무',
    } as Readonly<Record<string, string>>,
    percentPrecision: '백분율은 소수 10자리까지 입력한다.',
    decimalPrecision: '소수 12자리까지 입력한다.',
    errors: {
      INVALID_DECIMAL: '숫자로 입력한다.',
      TOO_LONG: '40자 이하로 입력한다.',
      SHARE_SUM_EXCEEDED: '캐시 읽기 비중과 쓰기 비중의 합은 100% 이하여야 한다.',
      UNKNOWN_WORKLOAD: '기준정보에 없는 업무가 있다. 업무를 다시 고른다.',
      DUPLICATE: '같은 업무를 두 번 골랐다.',
      UNKNOWN_OPTION: '기준정보에 없는 대안이다.',
      SEAT_OPTION: '좌석형 대안은 요청을 나눠 처리할 수 없다.',
      SAME_PRICING_CONDITION: '현재 시나리오와 같은 단가 조건이다. 다른 단가 조건을 고른다.',
    } as Readonly<Record<string, string>>,
    ranges: {
      topShare: '0% 이상 100% 미만으로 입력한다.',
      reduction: '0%보다 크고 100%보다 작게 입력한다.',
      readShare: '0% 이상 100% 이하로 입력한다.',
      writeShare: '0% 이상 100% 이하로 입력한다.',
      share: '0%보다 크고 100% 이하로 입력한다.',
      utilization: '0%보다 크고 100% 이하로 입력한다.',
      headroomFactor: '1 이상으로 입력한다.',
    } as Readonly<Record<string, string>>,
    impactsTitle: '확인할 영향',
    impactsNone: '비용 외에 확인할 영향이 없다.',
    combinedImpactsTitle: '모든 실험을 함께 적용할 때 확인할 영향',
    impacts: {
      qualityTier: (workload: string, share: string, required: string, offered: string) =>
        `${workload}: 요청의 ${share}를 요구 품질 등급(${required})보다 낮은 ${offered} 등급 대안으로 처리한다.`,
      responseSpeed: (workload: string) =>
        `${workload}: 하위 대안의 응답 속도 자료가 없어 응답 속도 목표 충족 여부를 확인하지 못했다.`,
      commitment: (option: string, months: string) => `${option}: 약정 기간 ${months}개월`,
      noCommitment: (option: string) => `${option}: 약정 없음`,
      utilization: (from: string, to: string) =>
        `GPU 가동률을 ${from}에서 ${to}로 높이면 요청 대기 시간이 늘 수 있다.`,
      headroom: (option: string, from: string, to: string) =>
        `${option}: 여유율을 ${from}배에서 ${to}배로 낮추면 수요 증가에 대응할 용량이 줄어든다.`,
    },
    chart: {
      title: '실험별 비용 절감액',
      description: (range: string) =>
        `${range} 누적 기준으로 실험마다 기준 시나리오보다 줄어든 금액이다. 오른쪽은 절감, 왼쪽은 증가다.`,
      sumRow: '실험별 차이 합계(참고)',
      combinedRow: '모든 실험 적용',
      lower: (amount: string) => `${amount} 절감`,
      higher: (amount: string) => `${amount} 증가`,
      same: '변화 없음',
      overlapMore: (amount: string) =>
        `모든 실험을 함께 적용한 비용이 실험별 차이를 더해 예상한 비용보다 ${amount} 많다(실험 간 중복 효과). 같은 업무에 여러 실험을 적용하면 효과가 겹칠 수 있으므로, 결합 결과는 모든 실험을 함께 적용해 다시 계산했다.`,
      overlapLess: (amount: string) =>
        `모든 실험을 함께 적용한 비용이 실험별 차이를 더해 예상한 비용보다 ${amount} 적다(실험 간 상승 효과). 결합 결과는 모든 실험을 함께 적용해 다시 계산했다.`,
      overlapZero: '모든 실험을 함께 적용한 비용이 실험별 차이를 더해 예상한 비용과 같다.',
      empty: '계산한 실험이 없다. 실험을 켜고 값을 입력하면 절감액을 표시한다.',
      tableCaption: '실험별 기준 대비 차이',
      experimentColumn: '실험',
      differenceColumn: '기준 대비 차이',
      rateColumn: '변화율',
      appliedColumn: '적용 업무',
      skippedColumn: '제외 업무',
      count: (count: string) => `${count}개`,
      referenceRow: '참고용 행이다. 실제로 계산한 시나리오가 아니다.',
    },
    workloadTable: {
      title: '업무별 실험 효과',
      note: '금액은 기간 누적이다. 모델 구성 실험으로 나눈 요청의 금액은 원래 업무에 합산한다. 또한 여러 업무가 함께 사용하는 대안의 공유 비용(GPU 대안의 비용 전체, API 대안의 고정비)은 업무별 토큰 비중으로 나누고, 대안을 선택한 업무에 토큰이 모두 없으면, 업무 수로 똑같이 나눈다. 따라서 실험을 적용하지 않은 업무의 금액도 바뀔 수 있다.',
      workloadColumn: '업무',
      baseColumn: '기준 시나리오',
      experimentsGroup: '실험별 차이',
      combinedGroup: '모든 실험 적용',
      cumulativeColumn: '누적 비용',
      differenceColumn: '기준 대비 차이',
    },
  },
  /** 화면에 설명 없이 나오는 용어의 설명이다. 용어 설명 풍선과 첫 방문 안내가 함께 사용한다. */
  glossary: {
    closed_api: {
      term: 'Closed API',
      description:
        '가중치를 공개하지 않은 모델을 모델 공급사의 API로 사용하는 방식이다. 예를 들어 Claude, GPT다.',
    },
    open_api: {
      term: 'Open API',
      description:
        '가중치를 공개한 모델을 추론 서비스 공급업체의 API로 사용하는 방식이다. 같은 모델도 공급업체마다 가격이 다를 수 있다.',
    },
    neocloud: {
      term: 'NeoCloud',
      description:
        'GPU 임대를 주력으로 하는 클라우드 공급업체다. 예를 들어 CoreWeave, Nebius, Lambda다.',
    },
    hyperscaler: {
      term: 'Hyperscaler',
      description:
        'AWS, Azure, Google Cloud처럼 여러 서비스를 함께 제공하는 대형 클라우드 공급업체다.',
    },
    basic: {
      term: 'Basic',
      description: '요약, 분류, 짧은 답변처럼 단순한 업무에 충분한 품질 등급이다.',
    },
    balanced: {
      term: 'Balanced',
      description: '분석, 문서 작성처럼 일반 업무에 필요한 중간 품질 등급이다.',
    },
    flagship: {
      term: 'Flagship',
      description: '복잡한 추론, 코딩, 에이전트 업무에 필요한 최고 품질 등급이다.',
    },
  },
  exampleNotice: {
    label: '예시 조직 안내',
    badge: '예시 조직 기준',
    body: '아래 결과는 기준정보의 예시 조직(기간별 직원 수, 업무별 참여율과 요청량) 조건으로 계산한 값이다. 조직의 조건을 입력하면 모든 화면의 결과를 다시 계산한다.',
    stepsLabel: '내 조건으로 계산하는 3단계',
    steps: [
      '기간별 직원 수를 입력한다.',
      '업무별 참여율과 요청량을 조직에 맞게 바꾼다.',
      '업무마다 필요한 품질 등급(Basic, Balanced, Flagship)을 고른다.',
    ],
    edit: '업무별 조합에서 내 조건 입력',
    termsLabel: '용어',
  },
  modelsPage: {
    refreshPerformance: '새 성능 자료 조회',
    newPerformance:
      '새 성능 자료가 있다. 조회하면 성능 근거만 변경하며, 가격과 조합 입력은 유지한다.',
    noCurrentPerformance: '현재 발행 성능이 없다. 화면은 이전에 조회한 자료를 표시한다.',
    withdrawnPerformance: (reason: string) =>
      `철회한 성능 자료다. 과거 근거로 표시한다. 사유: ${reason}`,
    title: '모델 성능 비교',
    description:
      '업무의 요청당 입력·출력 토큰으로 모델의 혼합 단가를 계산하고, 공개 벤치마크 지수와 함께 비교한다. 선택한 모델을 사용하는 API 대안을 업무별 조합에 적용할 수 있다.',
    loading: '모델 성능을 계산하는 중이다.',
    controls: '비교 조건',
    workload: '기준 업무',
    metric: '성능 지표',
    weights: '공개 여부',
    all: '전체',
    view: '보기 방식',
    viewChart: '그래프',
    viewTable: '표',
    xAxis: '업무 기준 혼합 단가(USD/100만 토큰, 로그 척도)',
    metricLabels: {
      eci: 'ECI(종합 지수)',
      gpqa_diamond: 'GPQA diamond(과학 추론 정답률)',
      swe_bench_verified: 'SWE-Bench verified(코딩 과제 해결률)',
      otis_mock_aime: 'OTIS Mock AIME(경시 수학 정답률)',
    } as Readonly<Record<string, string>>,
    workloadShape: (input: string, output: string, multiplier: string) =>
      `요청 1건: 입력 ${input}토큰, 출력 ${output}토큰, 반복 배수 ${multiplier}`,
    tooltip: {
      model: (name: string, company: string) => `${name} · ${company}`,
      tier: (tier: string, weights: string) => `${tier} · ${weights}`,
      interval: (score: string, low: string, high: string) => `${score}(신뢰 구간 ${low}~${high})`,
      price: (blended: string, input: string, output: string) =>
        `혼합 단가 ${blended} · 입력 ${input} · 출력 ${output}(100만 토큰당)`,
      priceSource: (title: string, asOf: string, sourceRef?: string) =>
        `가격: ${title}(단가 기준 ${asOf})${sourceRef === undefined ? '' : ` · ${sourceRef}`}`,
      performanceSource: (name: string, license: string, retrievedAt: string) =>
        `성능: ${name}(${license}) · 조회일 ${retrievedAt}`,
    },
    summary: (workload: string, count: number, frontier: string) =>
      `${workload} 업무 기준으로 모델 ${count}개를 비교했다. 파레토 선의 모델은 ${frontier}다.`,
    noFrontier: '없음',
    chartLabel: '모델별 혼합 단가와 성능 지표 산점도',
    chartHint: '점 위에 마우스를 올리면 지표, 가격, 출처를 표시한다. 선은 파레토 선이다.',
    chartLoading: '그래프를 불러오는 중이다.',
    chartFailed: '그래프를 불러오지 못했다. 아래 표에서 같은 값을 확인할 수 있다.',
    chartEmpty: {
      label: '그래프 표시 조건',
      title: '현재 조건으로 그래프를 표시할 수 없다.',
      demand:
        '업무의 요청당 입력·출력 토큰이 없어 혼합 단가를 계산할 수 없다. 업무·조건에서 수요를 입력하거나 입력 오류를 확인해야 한다.',
      filtered: '검색·공개 조건에 맞는 모델이 없다. 검색어나 공개 조건을 변경해야 한다.',
      values:
        '양수의 혼합 단가와 선택한 성능 지표를 함께 제공한 모델이 없다. 아래 표에서 가격·성능 미확인 상태를 확인한다. 단가가 0인 모델은 로그 축에서 제외한다.',
      enterDemand: '업무 수요 입력',
      resetFilters: '검색·공개 조건 초기화',
      showTable: '표로 보기',
    },
    legend: '품질 등급 색',
    frontierLegend: '파레토 선: 더 싸면서 지수가 같거나 높은 다른 모델이 없는 모델을 연결한 선',
    selectedLegend: '큰 점: 기준 업무에 선택한 대안의 모델',
    conclusion: (count: number, cheapest: string, price: string) =>
      `기준 업무의 요구 등급 이상 모델 중 파레토 선의 모델은 ${count}개이며, 혼합 단가가 가장 낮은 모델은 ${cheapest}(${price})다.`,
    noConclusion: '기준 업무의 요구 등급 이상 모델 중 비교할 수 있는 모델이 없다.',
    table: {
      label: '모델별 성능과 비용',
      model: '모델',
      company: '공급사 · 공개 여부',
      tier: '등급',
      score: '지표',
      blended: '혼합 단가(100만 토큰당)',
      requestCost: '요청 1건 비용',
      qualityPerCost: '지수 ÷ 혼합 단가',
      selfHost: '자체 운영(100만 토큰당)',
      selfHostValue: (cost: string, hardware: string, point: string, ratio: string) =>
        `${cost} · ${hardware}, 초당 ${point}토큰 · 지수 ÷ 비용 ${ratio}`,
      frontier: '파레토 선',
      action: '업무별 조합',
      onFrontier: '파레토 선',
      selected: '선택한 대안의 모델',
      sortBy: (label: string) => `${label} 기준으로 정렬`,
      notApplicable: '적용할 API 대안 없음',
      apply: (option: string) => `${option} 적용`,
    },
    applied: (workload: string, option: string) =>
      `${workload} 업무에 ${option}를 적용했다. 업무별 조합 화면에서 비용을 다시 확인해야 한다.`,
    openMix: '업무별 조합에서 확인',
    inversions: {
      heading: (count: number) => `등급 역전 ${count}쌍`,
      note: '낮은 등급 모델의 지수가 높은 등급 모델보다 신뢰 구간을 넘어 높은 쌍이다. 등급 기준은 기준정보의 분류이며, 이 화면은 등급을 바꾸지 않는다.',
      item: (lower: string, lowerTier: string, higher: string, higherTier: string) =>
        `${lower}(${lowerTier}) > ${higher}(${higherTier})`,
      more: (count: number) => `외 ${count}쌍`,
    },
    missing: {
      heading: (count: number) => `성능 자료 없음 ${count}개`,
      reasons: {
        not_mapped: '출처에 같은 이름의 모델이 없다',
        source_missing: '대응한 모델이 출처 자료에 없다',
        metric_missing: '선택한 지표의 점수가 없다',
        price_missing: '계산할 단가가 없다',
      } as Readonly<Record<string, string>>,
    },
    sources: {
      heading: '자료 출처와 제한',
      performance: (citation: string) => `성능 자료: ${citation}`,
      license: '사용 허가 조건',
      price: (title: string, asOf: string) =>
        `가격 자료: ${title}(단가 기준 ${asOf})의 모델별 대표 단가`,
      limitation:
        '벤치마크 점수는 공개 과제의 결과이며, 조직의 업무 품질과 다를 수 있다. 응답 속도와 첫 토큰 지연은 공개 표시가 가능한 출처가 없어 표시하지 않는다.',
    },
  },
  catalogPage: {
    title: '모델·가격 목록',
    description:
      '모델과 공급 채널별 단가를 비교한다. 기준정보의 검증 상태와 가격 기록의 출처·용도를 확인한다. 단위가 다른 단가는 서로 환산하지 않는다.',
    loading: '모델 목록을 불러오는 중이다.',
    unavailable: '모델 목록 파일을 불러오지 못했다. 네트워크 연결을 확인한 뒤 다시 불러온다.',
    failed: (code: string, message: string) => `모델 목록을 불러올 수 없다(${code}): ${message}`,
    retry: '다시 불러오기',
    filters: '모델 필터',
    all: '전체',
    tierFilter: '품질 등급',
    channelFilter: '공급 채널',
    weightsFilter: '공개 여부',
    channels: { api: 'API', gpu: 'GPU', seat: '좌석 구독' },
    weights: { open: '공개 가중치', closed: '비공개' },
    unclassifiedTier: '등급 미분류',
    unconfirmedWeights: '가중치 공개 여부 미확인',
    count: (shown: number, total: number) => `모델 ${total}개 중 ${shown}개 표시`,
    search: '모델 검색',
    sort: {
      label: '정렬',
      catalog: '모델 단가표 순서',
      name: '이름 순',
      input_price: '입력 단가 낮은 순',
    },
    inconsistentCount: (count: number) => `단가 기록 불일치 ${count}개`,
    empty: '조건에 맞는 모델이 없다. 필터를 바꾼다.',
    table: {
      caption: '모델 목록',
      model: '모델',
      tier: '품질 등급',
      input: '입력 단가',
      output: '출력 단가',
      channels: '공급 채널',
      agreement: '단가 기록',
      note: '입력 단가와 출력 단가는 모델 단가표의 토큰 100만 개당 단가다. 단가 기록은 워크북 시트 3곳(모델 단가표, 비용 분석표, 모델 조사표)의 토큰 단가가 서로 같은지 표시한다. 목록의 단가는 기준정보 통화(USD)로 표시하며, 표시 통화를 원화로 바꿔도 환산하지 않는다.',
      noPrice: '없음',
      selectPrice: '조건 선택',
      currentNote:
        '과거 기록과 묶음 평균은 정보용으로 표시하고, 현재 계산 가격의 일치 여부에서 제외한다.',
      companyLine: (company: string, weights: string) => `${company} · ${weights}`,
    },
    agreement: {
      none: '기록 없음',
      single: '1건',
      consistent: (count: number) => `일치(${count}건)`,
      inconsistent: (count: number) => `불일치(${count}건)`,
    },
    detail: {
      label: '모델 상세',
      meta: (company: string, weights: string, tier: string) =>
        `${company} · ${weights} · ${tier} 등급`,
      source: (ref: string) => `원본 위치: ${ref}`,
      aliases: (names: string) => `다른 표기: ${names}`,
      useCase: '적합한 용도',
      capabilities: '주요 기능',
      pricesTitle: '채널별 단가 비교',
      selectPrice: '채널·리전·가격 조건을 정한 뒤 계산 단가를 선택한다.',
      calculationInconsistent: (count: number) =>
        `같은 계산 가격 개정의 단가 기록 ${count}건이 서로 다르다.`,
      channelColumn: '채널',
      recordColumn: '기록',
      priceColumn: '단가와 단위',
      inconsistent: (count: number) =>
        `단가 기록 불일치: 워크북 시트의 토큰 단가 기록 ${count}건이 서로 다르다. 비용 계산은 대시보드 대안의 단가를 사용한다.`,
      unitNote:
        '단위가 다른 단가(토큰 100만 개당, GPU 시간당, 좌석당 월)는 서로 환산하거나 순위를 매기지 않는다. 따라서 GPU 단가와 토큰 단가는 월 사용량을 정한 뒤',
      crossoverLink: '전환 지점 화면에서 비교',
      unitNoteEnd: '한다.',
      noPrices: '기록한 단가가 없다.',
      metricsTitle: '공통 지표',
      metricColumn: '측정 항목',
      valueColumn: '값',
      sourceColumn: '출처',
      measuredAtColumn: '측정일',
      notRecorded: '미기재',
      metricsNote:
        '값은 원문 표기다. 벤치마크는 모델마다 측정 항목이 달라 모델 사이의 순위로 사용하지 않는다.',
      noMetrics: '기록한 지표가 없다.',
      optionsTitle: '이 모델을 사용하는 대시보드 대안',
      option: (name: string, channel: string) => `${name} · ${channel}`,
      noOptions: '이 모델을 사용하는 대시보드 대안이 없다.',
      profileTitle: '모델 조사 기록',
      profileSummary: (name: string) => `${name} 조사 기록`,
      noProfile: '모델 조사표에 이 모델의 기록이 없다.',
      profileFields: {
        description: '설명',
        enterpriseVersion: '기업용 버전',
        agentic: '에이전트 기능',
        multimodal: '멀티모달',
        strengths: '강점',
        primaryUseCase: '주요 용도',
        adoption: '도입 사례',
        pricingModel: '가격 모델',
        limitations: '한계',
      },
    },
    price: {
      token: (input: string, output: string) => `입력 ${input} · 출력 ${output}`,
      tokenUnit: '토큰 100만 개당',
      sources: {
        model_price_sheet: '모델 단가표',
        cost_analysis: '비용 분석표',
        research: '모델 조사표',
        deployment_option: '대시보드 대안',
        published_price: '발행 가격',
      },
      purposes: {
        calculation: '계산 가격',
        historical: '정보용 과거 기록',
        bundle_average: '정보용 묶음 평균',
      },
      commitmentMonths: (months: string) => `${months}개월 약정`,
      upfrontPerUnit: (amount: string) => `구성 단위 선납액 ${amount}`,
      billedHoursPerMonth: (hours: string) => `월 과금 시간 ${hours}시간`,
      recordedName: (name: string) => `원문 표기: ${name}`,
      optionModels: (names: string) => `모델 표기: ${names}`,
      perGpu: 'GPU 1개',
      perUnit: (gpus: string) => `구성 단위(GPU ${gpus}개)`,
      perHour: '시간당',
      perMonth: '월 단가',
      purchase: '구매가',
      seatUnit: '좌석당 월',
      minimumSeats: (seats: string) => `최소 ${seats}석`,
      separator: ' · ',
    },
    metricKinds: {
      context_window: '컨텍스트 창',
      max_output: '최대 출력 토큰',
      speed: '응답 속도',
      benchmark: '벤치마크',
    },
    benchmark: (label: string) => `벤치마크 · ${label}`,
    unlinked: {
      title: '모델에 연결하지 않은 이름',
      description:
        '이름이 모델 단가표와 같지 않고 별칭 사전에도 없는 기록이다. 같은 모델인지 원문으로 확인할 수 없으므로 모델 목록에 합치지 않는다.',
      nameColumn: '이름',
      pricesColumn: '기록한 단가',
      optionsColumn: '대시보드 대안',
      noteColumn: '사유',
      refsColumn: '원본 위치',
      none: '없음',
      price: (source: string, price: string) => `${source} ${price}`,
    },
  },
  crossoverText: {
    heading: (tokens: string, tier: string) => `월 ${tokens} · ${tier} 등급의 월 비용`,
    lowest: (tokens: string, name: string) => `월 ${tokens}에서는 ${name}의 월 비용이 가장 낮다.`,
    gap: (name: string, gap: string) => `두 번째로 낮은 ${name}보다 월 ${gap} 낮다.`,
    tie: (tokens: string, names: string) =>
      `월 ${tokens}에서는 ${names}의 월 비용이 같고 가장 낮다.`,
    only: (tokens: string, name: string) =>
      `월 ${tokens}에서 월 비용을 산정한 대안은 ${name}뿐이다.`,
    none: (tokens: string) => `월 ${tokens}에서 월 비용을 산정한 대안이 없다.`,
    crossoverFound: (tokens: string, selfHost: string, api: string) =>
      `월 사용량이 ${tokens}에 이르면 ${selfHost}의 월 비용이 ${api} 이하가 된다.`,
    crossoverAtStart: (tokens: string, selfHost: string, api: string) =>
      `사용량 범위의 시작(월 ${tokens})부터 ${selfHost}의 월 비용이 ${api} 이하다.`,
    crossoverNone: (min: string, max: string, selfHost: string, api: string) =>
      `월 ${min}~${max} 범위에서는 ${selfHost}의 월 비용이 ${api} 이하가 되지 않는다.`,
    crossoverUnknown: (selfHost: string, api: string, reason: string) =>
      `${selfHost}, ${api}의 전환 지점을 산정하지 못했다(${reason}).`,
    thresholdNeeded: (
      selfHost: string,
      api: string,
      threshold: string,
      current: string,
      source: string,
    ) =>
      `선택한 월 사용량에서 ${selfHost}의 월 비용이 ${api} 이하가 되려면, GPU당 월 처리량이 ${threshold} 이상이어야 한다. 현재 가정은 GPU당 월 ${current}(${source})이다.`,
    thresholdMet: (
      current: string,
      source: string,
      selfHost: string,
      api: string,
      threshold: string,
    ) =>
      `현재 처리량 가정(GPU당 월 ${current}, ${source})에서 ${selfHost}의 월 비용이 ${api} 이하다. 선택한 월 사용량에서 ${api} 이하가 되는 최소 처리량은 GPU당 월 ${threshold}이다.`,
    fixedCostExceeds: (operating: string, api: string, apiCost: string, selfHost: string) =>
      `운영 고정비(월 ${operating})만으로 ${api}의 월 비용(${apiCost}) 이상이다. 처리량을 높여도 ${selfHost}의 월 비용이 ${api} 이하가 되지 않는다.`,
    minCapacityCostExceeds: (selfHost: string, api: string) =>
      `GPU 1개로 선택한 월 사용량을 처리해도, ${selfHost}의 월 비용이 ${api}보다 높다.`,
    notFoundInRange: (selfHost: string, api: string) =>
      `탐색 범위 안에서 ${selfHost}의 월 비용이 ${api} 이하가 되는 처리량을 찾지 못했다.`,
    thresholdUnknown: (reason: string) => `처리량 임계값을 산정하지 못했다(${reason}).`,
    measuredThresholdNeeded: (
      selfHost: string,
      api: string,
      threshold: string,
      current: string,
      source: string,
    ) =>
      `선택한 월 사용량에서 ${selfHost}의 월 비용이 ${api} 이하가 되려면, GPU당 월 처리량이 ${threshold} 이상이어야 한다. 현재 측정 곡선의 처리량은 GPU당 월 ${current}(${source})이다.`,
    measuredThresholdMet: (
      current: string,
      source: string,
      selfHost: string,
      api: string,
      threshold: string,
    ) =>
      `측정 곡선의 처리량(GPU당 월 ${current}, ${source})에서 ${selfHost}의 월 비용이 ${api} 이하다. 선택한 월 사용량에서 ${api} 이하가 되는 최소 처리량은 GPU당 월 ${threshold}이다.`,
    measuredThresholdUnknown: (selfHost: string, api: string, threshold: string) =>
      `선택한 월 사용량에서 ${selfHost}의 월 비용이 ${api} 이하가 되려면, GPU당 월 처리량이 ${threshold} 이상이어야 한다. 측정 범위 밖 운영점이 있어 측정 곡선의 처리량을 산정하지 못했다.`,
    measuredCurve: '측정 곡선',
    measuredApproximated: '측정 곡선, 근사값',
    curveScaled: '처리량 곡선이 있으면 곡선의 모든 측정점이 같은 비율로 달라진다고 가정한다.',
    note: '같은 품질 등급의 대안만 비교한다. 같은 등급이어도 모델이 다르면 품질 차이를 함께 검토한다.',
  },
  reportPage: {
    title: '비용 검토 보고서',
    description:
      '현재 시나리오의 결론, 핵심 지표, 기간별 비용, 업무별 선택, 가정, 비교 조건을 한 문서로 정리한다. 인쇄 창에서 PDF로 저장할 수 있고, 같은 결과를 JSON 파일로 내보낼 수 있다.',
    subtitle: (workloadSet: string, span: string) => `${workloadSet} · ${span}`,
    record: (runId: string, priceAsOf: string, verification: string) =>
      `계산 실행 ID ${runId} · 가격 기준 ${priceAsOf} · ${verification}`,
    loading: '보고서를 만드는 중이다.',
    failed: (code: string, message: string) => `보고서를 만들 수 없다(${code}): ${message}`,
    relatedList: '관련 결론',
    brief: {
      title: '임원 요약',
      description:
        '현재 시나리오의 결론, 필요 예산, 절감액, 결론이 달라지는 조건, 확정에 필요한 항목을 A4 1쪽으로 정리한다.',
      sections: {
        conclusion: '결론',
        budget: '필요 예산',
        savings: '절감액',
        reasons: '조건부 사유',
        conditions: '결론이 달라지는 조건',
        toConfirm: '확정에 필요한 항목',
      },
      noReasons: '조건부 사유가 없다.',
      noConditions: '결론이 달라지는 조건이 없다.',
      noConfirm: '현재 보고서에 기록한 추가 확인 항목이 없다.',
      priceConfirmation: '가격 근거가 미검증이다. 공급업체·조건·가격 확인일을 확인한다.',
      unknownConfirmation: (label: string, cost: string) =>
        `${label}: ${cost}. 입력·가격·성능 근거를 확인한다.`,
      moreConfirm: (count: number) =>
        `그 밖의 확인 항목 ${count}개는 전체 보고서의 조건·가정에서 확인한다.`,
      priceAsOf: (date: string) => `가격 확인일 ${date}`,
      runId: (runId: string) => `계산 실행 ID ${runId}`,
      assumptionChanges: (label: string) =>
        `${label}의 값이 낮음이나 높음 범위로 바뀌면 결론이 바뀐다.`,
      confirmItem: (label: string, decision: string, swing: string) =>
        `${label}: 결론 ${decision}, 변화 폭 ${swing}`,
      actions: '임원 요약 작업',
      print: '인쇄',
      printHint: '인쇄 창에서 A4 1쪽 PDF로 저장할 수 있다.',
      fullReport: '전체 보고서 보기',
      open: '임원 요약 1쪽 보기',
    },
    recommendedSavingLabel: '추가 절감 기회',
    recommendedSaving: (span: string, amount: string) =>
      `추천 조합을 적용하면 ${span} 누적 비용이 선택 조합보다 ${amount} 낮다.`,
    relatedConclusion: (question: string, headline: string) => `${question}: ${headline}`,
    actions: '보고서 작업',
    print: '인쇄',
    printHint:
      '인쇄 창에서 PDF로 저장할 수 있다. 이동 막대, 문맥 막대, 보고서 작업 영역은 인쇄하지 않는다.',
    exportJson: 'JSON 내보내기',
    exportHint:
      'JSON 파일에는 계산 실행 기록, 시나리오 입력, 결과 금액을 기록한다. 산정하지 못한 금액은 0이 아니라 null과 사유 코드로 기록한다.',
    exporting: 'JSON 파일을 만드는 중이다.',
    exported: (fileName: string) => `${fileName} 파일을 내려받았다.`,
    exportFailed: (code: string) => `JSON 파일을 만들 수 없다(${code}).`,
    exportUnexpected: 'JSON 파일을 만들지 못했다. 페이지를 새로 고친 뒤 다시 시도한다.',
    contents: '보고서 목차',
    sections: {
      basis: '계산 기준',
      decisions: '결론',
      kpis: '핵심 지표',
      periods: '기간별 비용',
      workloads: '업무별 선택',
      conditions: '결론이 달라지는 조건',
      assumptions: '확인이 필요한 가정',
      comparability: '비교 조건 점검',
      issues: '확인 사항',
    },
    basis: {
      workloadSet: '업무 묶음',
      periods: '기간과 직원 수',
      period: (label: string, months: string, employees: string) =>
        `${label} ${months}개월·직원 ${employees}명`,
      release: '기준정보',
      releaseValue: (title: string, releaseId: string) => `${title}(${releaseId})`,
      priceAsOf: '가격 기준',
      verification: '검증 상태',
      pricingCondition: 'GPU 단가 조건',
      currency: '표시 통화',
      runId: '계산 실행 ID',
      engineVersion: '계산 엔진 버전',
    },
    hardware: {
      title: (option: string) => `하드웨어 대안: ${option}`,
      model: '모델',
      priceSource: '가격 출처',
      hash: (value: string) => `해시 ${value}`,
    },
    currency: {
      rate: (from: string, value: string, to: string) => `1 ${from} = ${value} ${to}`,
      source: (currency: string) => `${currency}(기준정보 통화)`,
      reference: (currency: string, rate: string, asOf: string, sourceRef: string) =>
        `${currency}, ${rate}(기준정보 환율, 기준일 ${asOf}, 원본 위치 ${sourceRef})`,
      selected: (
        currency: string,
        rate: string,
        provider: string,
        asOf: string,
        revisionId: string,
        reference: string,
        referenceAsOf: string,
        sourceRef: string,
      ) =>
        `${currency}, ${rate}(${provider}, 기준일 ${asOf}, 환율 개정 ${revisionId}). 기준정보 환율은 ${reference}(기준일 ${referenceAsOf}, 원본 위치 ${sourceRef})다.`,
      provider: { ECB: 'ECB 환율', organization: '조직 수동 기준' },
      user: (currency: string, rate: string, reference: string, asOf: string, sourceRef: string) =>
        `${currency}, ${rate}(사용자 입력 환율). 기준정보 환율은 ${reference}(기준일 ${asOf}, 원본 위치 ${sourceRef})다.`,
    },
    kpis: {
      selected: (span: string, subject = SELECTED_MIX) => `${subject} 누적 비용(${span})`,
      baseline: (baseline: string, span: string) => `${baseline} 누적 비용(${span})`,
      difference: (baseline: string) => `${baseline} 대비 차이`,
      differenceValue: (amount: string, rate: string) => `${amount}(${rate})`,
      perUser: '직원 1인당 월 비용',
      perRequest: '요청 1건당 비용',
      budget: '예산 대비 차이',
      budgetValue: (variance: string, budget: string, forecast: string) =>
        `${variance}(예산 ${budget}, 전망 ${forecast})`,
      budgetUnknownValue: (variance: string, budget: string) => `${variance}, 예산 ${budget}`,
    },
    periodsTable: {
      period: '기간',
      selected: '선택 조합',
      cumulative: '누적',
      baseline: '기준안',
      perUser: '직원 1인당 월',
      perRequest: '요청 1건당',
      budget: '예산',
      variance: '예산 대비',
    },
    workloadsTable: {
      workload: '업무',
      option: '선택 대안',
      baselineOption: '기준안 대안',
      cumulative: '누적',
    },
    assumptionsTable: {
      assumption: '가정',
      low: '낮음 값',
      base: '기준 가정',
      high: '높음 값',
      swing: '변화 폭',
      source: (ref: string) => `원본 위치 ${ref}`,
      formula:
        '변화 폭은 가정을 낮음, 기준, 높음 값으로 바꿔 다시 계산한 선택 조합 누적 비용 중 가장 큰 값과 가장 작은 값의 차이다.',
      empty: '기준정보에 가정 범위가 없다.',
    },
    issues: {
      refs: (refs: string) => `원본 위치 ${refs}`,
      empty: '기준정보에 기록한 확인 사항이 없다.',
    },
    source: (note: string) => `출처: ${note}`,
  },
} as const
