import type {
  BaselineDto,
  CalculationRecordDto,
  CostComponent,
  CostValueDto,
  EvidenceDto,
  RatioDto,
} from '@/application/dtos/common'

/** 업무 조건 위반이다. 응답 속도 위반의 required와 offered는 사용자당 초당 토큰이다. */
export interface ViolationDto {
  readonly code: string
  readonly required: string
  readonly offered: string
}

/** 근거가 없어 충족 여부를 확인하지 못한 업무 조건이다. */
export interface UnconfirmedDto {
  readonly code: string
  /** 조건이 요구하는 값이다. 응답 속도는 목표 응답 속도이고, 좌석형 사용량 한도처럼 요구 값이 없으면 값이 없다. */
  readonly required?: string
}

export interface CellPeriodCostDto {
  readonly periodId: string
  readonly cost: CostValueDto
  /** 금액을 계산한 순서대로 나열한 근거다. */
  readonly evidence: readonly EvidenceDto[]
}

/** 업무 하나와 배포 방식 하나의 칸이다. 조건을 충족하지 않으면 비용 없이 차단 사유만 가진다. */
export interface MixCellDto {
  readonly workloadId: string
  readonly optionId: string
  readonly eligible: boolean
  readonly violations: readonly ViolationDto[]
  /** 선택할 수 있지만 확인이 필요한 조건이다. 조건을 충족하지 않는 칸은 비어 있다. */
  readonly unconfirmed: readonly UnconfirmedDto[]
  readonly selected: boolean
  readonly baseline: boolean
  /** 이 칸을 선택했을 때 이 업무에 배분되는 기간별 금액이다. */
  readonly periods?: readonly CellPeriodCostDto[]
  readonly cumulative?: CostValueDto
  /** 이 칸을 선택했을 때 조합 전체의 누적 금액과 현재 선택 대비 차이다. */
  readonly totalIfSelected?: CostValueDto
  readonly deltaIfSelected?: CostValueDto
  /**
   * 같은 업무에서 선택 시 합계가 같거나 낮고 품질 등급이 같거나 높은 대안이다. 이 칸이 우위를 잃지 않았거나,
   * 조건을 충족하지 않거나, 금액을 산정하지 못했으면 값이 없다.
   */
  readonly dominatedBy?: string
  /** 우위 대안만 표시할 때 이 칸을 표시하는지 여부다. 선택 칸과 기준안 칸은 항상 표시한다. */
  readonly shownWhenDominantOnly: boolean
}

export interface ComponentCostDto {
  readonly component: CostComponent
  readonly cost: CostValueDto
  readonly evidence: EvidenceDto
}

export interface AllocationDto {
  readonly workloadId: string
  /** 배분 비중이다. 좌석형 대안은 사용자 수 비중, 그 밖의 대안은 토큰 비중이다. 전체 값이 0이면 없다. */
  readonly share?: string
  readonly cost: CostValueDto
}

/** 업무별로 산정하는 비용이다. API 대안의 토큰 비용이다. */
export interface DirectCostDto {
  readonly workloadId: string
  readonly cost: CostValueDto
  readonly evidence: EvidenceDto
}

/** 선택한 배포 방식 하나의 기간 비용이다. 공유 비용은 대안 단위로 한 번 계산한다. */
export interface OptionPeriodDto {
  readonly optionId: string
  readonly workloadIds: readonly string[]
  /** 대안 비용 = 업무별 직접 비용 합계 + 공유 비용이다. */
  readonly cost: CostValueDto
  readonly sharedCost: CostValueDto
  /** GPU 대안과 좌석형 대안은 비어 있다. */
  readonly directCosts: readonly DirectCostDto[]
  /**
   * 공유 비용의 요소별 금액이다. GPU 대안의 GPU 비용과 반복 비용, 좌석형 대안의 좌석 비용과 반복 비용, API
   * 대안의 고정비다.
   */
  readonly components: readonly ComponentCostDto[]
  readonly allocations: readonly AllocationDto[]
  readonly allocationEvidence: EvidenceDto
  readonly sizingEvidence?: EvidenceDto
  readonly activeGpus?: string
  readonly purchasedGpus?: string
  /** 좌석형 대안의 구독 좌석 수다. */
  readonly seats?: string
}

export interface MixPeriodTotalDto {
  readonly periodId: string
  readonly total: CostValueDto
  readonly cumulative: CostValueDto
  readonly cumulativeEvidence: EvidenceDto
  readonly options: readonly OptionPeriodDto[]
}

/** 선택한 대안 하나의 모든 기간 누적 금액이다. */
export interface MixOptionTotalDto {
  readonly optionId: string
  readonly workloadIds: readonly string[]
  readonly cumulative: CostValueDto
}

export interface MixTotalsDto {
  readonly selection: Readonly<Record<string, string>>
  readonly periods: readonly MixPeriodTotalDto[]
  /** 선택한 대안별 누적 금액이다. 기준정보의 대안 순서를 따른다. */
  readonly options: readonly MixOptionTotalDto[]
  /** 마지막 기간까지의 누적 금액이다. */
  readonly cumulative: CostValueDto
  /** 채택 규칙을 적용한 실제 처리 수요다. 원본 업무와 파생 분기의 연결을 보존한다. */
  readonly processingBranches?: readonly {
    readonly periodId: string
    readonly workloadId: string
    readonly originalWorkloadId: string
    readonly optionId: string
    readonly monthlyInputTokens: string
    readonly monthlyOutputTokens: string
    readonly monthlyRequests: string | null
    readonly requestShare: string | null
    readonly cost: CostValueDto
  }[]
}

export interface ComparabilityIssueDto {
  readonly code: string
  readonly optionId?: string
  readonly missingComponents?: readonly string[]
  readonly entries?: readonly { readonly optionId: string; readonly value: string }[]
}

export interface ComparabilityDto {
  readonly comparable: boolean
  readonly optionIds: readonly string[]
  readonly issues: readonly ComparabilityIssueDto[]
}

/** 업무별 조합 화면(시안 C)의 표시 데이터다. */
export interface MixViewDto {
  readonly record: CalculationRecordDto
  readonly cells: readonly MixCellDto[]
  readonly selected: MixTotalsDto
  readonly baseline: MixTotalsDto
  /** 기준안의 이름 종류와 대안이다. 화면은 요약과 같은 규칙으로 기준안 이름을 만든다. */
  readonly baselineIdentity: BaselineDto
  /** 선택 조합의 누적 금액 - 기준안의 누적 금액이다. */
  readonly difference: CostValueDto
  readonly changeRate: RatioDto
  readonly comparability: ComparabilityDto
}
