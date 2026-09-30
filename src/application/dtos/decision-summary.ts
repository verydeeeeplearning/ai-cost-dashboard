import type {
  BaselineDto,
  CalculationRecordDto,
  CostValueDto,
  EvidenceDto,
  MoneyDto,
  RatioDto,
} from '@/application/dtos/common'
import type { ComparabilityDto } from '@/application/dtos/mix-view'
import type { BudgetMode } from '@/application/dtos/scenario-input'
import type { MeasuredThroughputDto, ThroughputDto } from '@/application/dtos/scenario-overview'

export type DecisionQuestionTypeDto = 'budget' | 'deployment_mix' | 'savings'
export type DecisionStatusDto = 'recommend' | 'conditional' | 'comparison_only'

export interface DecisionReasonDto {
  readonly code: string
  readonly subjects: readonly string[]
}

export interface DecisionConditionDto {
  readonly code: string
  readonly subjectId: string
  readonly value: string
}

/** 결론은 문장 문자열이 아니라 구조화된 항목이다. 화면이 규칙 템플릿으로 문장을 만든다. */
export interface DecisionStatementDto {
  readonly questionType: DecisionQuestionTypeDto
  readonly status: DecisionStatusDto
  readonly recommendation?: {
    readonly selection: readonly { readonly workloadId: string; readonly optionId: string }[]
    readonly total: MoneyDto
    readonly baseline?: { readonly difference: MoneyDto; readonly changeRate?: string }
  }
  readonly conditions: readonly DecisionConditionDto[]
  readonly reasons: readonly DecisionReasonDto[]
}

export interface AssumptionOutcomeDto {
  readonly total: CostValueDto
  readonly preferred: 'selection' | 'baseline' | 'undetermined'
}

/** 확인이 필요한 가정이다. 변화 폭이 큰 순서로 정렬한다. */
export interface AssumptionDto {
  readonly assumptionId: string
  readonly label: string
  readonly note: string
  readonly sourceRef?: string
  readonly low: AssumptionOutcomeDto
  readonly base: AssumptionOutcomeDto
  readonly high: AssumptionOutcomeDto
  readonly swing: CostValueDto
  readonly changesDecision: boolean
}

export type SearchResultDto<Found> =
  | ({ readonly status: 'found' } & Found)
  | { readonly status: 'not_found'; readonly reasonCode: string }
  | {
      readonly status: 'unknown'
      readonly reasonCode: string
      readonly missingFields: readonly string[]
    }

/**
 * 자체 운영 전환의 기준이 되는 GPU 처리량이다(시안 A의 '결론이 달라지는 조건' 카드).
 * 자체 운영과 API 중 하나를 고를 수 있는 업무의 월 사용량에서, 운영 고정비를 포함한 자체 운영 월 비용이
 * 같은 등급에서 가장 저렴한 API의 월 비용 이하가 되는 최소 처리량이다. 선택 조합과 기준안의 우열이 바뀌는
 * 처리량은 결론의 조건(THROUGHPUT_AT_LEAST, THROUGHPUT_BELOW)으로 따로 제공한다.
 */
export interface TippingPointDto {
  readonly selfHostOptionId: string
  readonly apiOptionId: string
  readonly periodId: string
  readonly monthlyTokens: string
  readonly throughput: ThroughputDto
  readonly operatingCostPerMonth: CostValueDto
  readonly result: SearchResultDto<{
    readonly tokensPerGpuPerMonth: string
    readonly selfHostCost: MoneyDto
    readonly apiCost: MoneyDto
  }>
}

/**
 * 하드웨어 대안 1개의 전환 조건이다. 하드웨어 대안과 같은 등급의 API 대안의 조건을 모두 충족하고, 측정 곡선을 적용한
 * 업무의 사용량(사용량이 있는 마지막 기간)에서, 입력한 가격으로 처리량 임계값을 구한다. 충족 여부는 측정 곡선으로
 * 계산한 월 비용(운영 고정비 포함)이 같은 등급에서 가장 저렴한 API의 월 비용 이하인지다. 임계값은 탐색 단위의
 * 배수이므로, 측정 처리량이 임계값보다 조금 낮아도, 월 비용이 API 이하일 수 있다.
 */
export interface HardwareTippingPointDto {
  readonly optionId: string
  readonly apiOptionId: string
  readonly periodId: string
  readonly monthlyTokens: string
  /** 측정 곡선의 GPU당 월 처리량이다. 산정할 수 없으면, 없다. */
  readonly measured?: MeasuredThroughputDto
  /** 측정 곡선으로 계산한 자체 운영 월 비용이다. 운영 고정비를 포함한다. */
  readonly selfHostCost: CostValueDto
  readonly apiCost: CostValueDto
  /** 자체 운영의 월 운영 고정비다. 임계값을 찾지 못한 사유(FIXED_COST_EXCEEDS)를 설명할 때 사용한다. */
  readonly operatingCostPerMonth: CostValueDto
  /** met은 월 비용이 API 이하, not_met은 API 초과, unknown은 월 비용을 산정하지 못한 상태다. */
  readonly status: 'met' | 'not_met' | 'unknown'
  readonly result: SearchResultDto<{
    readonly tokensPerGpuPerMonth: string
    readonly selfHostCost: MoneyDto
    readonly apiCost: MoneyDto
  }>
}

/** 단위 비용과 그 근거다. */
export interface UnitCostDto {
  readonly cost: CostValueDto
  readonly evidence: EvidenceDto
}

/** 예산 대비 차이다. 차이는 전망 − 예산이며, 양수이면 전망이 예산을 넘는다. */
export interface BudgetVarianceDto {
  readonly budget: MoneyDto
  readonly forecast: CostValueDto
  readonly variance: CostValueDto
  readonly varianceRate: RatioDto
  readonly evidence: EvidenceDto
}

/** 선택 조합의 기간 금액과 단위 비용이다. */
export interface SummaryPeriodDto {
  readonly periodId: string
  readonly total: CostValueDto
  readonly cumulative: CostValueDto
  /** 기간 비용 ÷ (사용자 수 × 개월 수)다. */
  readonly costPerUserPerMonth: UnitCostDto
  /** 기간 비용 ÷ 기간 요청 수다. */
  readonly costPerRequest: UnitCostDto
  /** 기간별 예산을 입력했을 때만 있다. */
  readonly budgetVariance?: BudgetVarianceDto
}

/** 핵심 지표 중 단위 비용과 예산 대비 차이다. 필요 예산과 기준안 대비 차이는 budget과 savings에 있다. */
export interface SummaryKpisDto {
  /** 전체 기간의 누적 비용 ÷ 사용자·월 합계다. */
  readonly costPerUserPerMonth: UnitCostDto
  /** 전체 기간의 누적 비용 ÷ 요청 수 합계다. */
  readonly costPerRequest: UnitCostDto
  /** 예산을 입력했을 때만 있다. 누적 전망을 누적 예산(기간별 예산이면 합계)과 비교한다. */
  readonly budgetVariance?: BudgetVarianceDto & { readonly mode: BudgetMode }
}

/** 의사결정 요약 화면(시안 A)의 표시 데이터다. */
/** 업무 1개의 선택 변경이다. */
export interface SelectionChangeDto {
  readonly workloadId: string
  readonly fromOptionId: string
  readonly toOptionId: string
}

/**
 * 조건을 충족하는 최저 비용 조합이다. 후보는 업무 조건을 충족하고, 확인 필요 조건이 없는 대안이며, 공유 GPU 비용을
 * 포함한 조합 평가로 계산한다.
 */
export interface RecommendedMixDto {
  readonly selection: readonly { readonly workloadId: string; readonly optionId: string }[]
  readonly total: MoneyDto
  /** 추천 조합의 누적 금액 - 선택 조합의 누적 금액이다. 음수이면, 추천 조합이 저렴하다. */
  readonly differenceFromSelected: CostValueDto
  /** 선택 조합과 다른 업무다. 업무 순서를 따른다. */
  readonly changes: readonly SelectionChangeDto[]
  /** exhaustive는 전수 탐색, coordinate는 후보 조합이 많아 업무 순서의 좌표 탐색으로 찾은 조합이다. */
  readonly method: 'exhaustive' | 'coordinate'
}

/** 업무 1개의 대안만 바꿨을 때의 누적 금액 감소액이다. */
export interface SavingsOpportunityDto extends SelectionChangeDto {
  readonly reduction: MoneyDto
}

export interface DecisionSummaryDto {
  readonly record: CalculationRecordDto
  /**
   * 조직 조건(업무 묶음, 기간별 직원 수, 업무 조건)이 기준정보의 예시 조직과 같으면 true다. 화면은 '예시 조직 기준' 표지와
   * 조건 입력 안내를 표시한다.
   */
  readonly exampleOrganization: boolean
  readonly statements: readonly DecisionStatementDto[]
  readonly comparability: ComparabilityDto
  readonly workloadsWithoutQualityCondition: readonly string[]
  readonly budget: {
    readonly periods: readonly SummaryPeriodDto[]
    readonly cumulative: CostValueDto
  }
  readonly kpis: SummaryKpisDto
  readonly savings: {
    readonly baseline: BaselineDto
    readonly baselineCumulative: CostValueDto
    readonly difference: CostValueDto
    readonly changeRate: RatioDto
  }
  readonly tippingPoint?: TippingPointDto
  /**
   * 하드웨어 대안별 전환 조건이다. 대안 순서를 따른다. 하드웨어 대안이 없는 시나리오는 없고, 같은 등급의 API 대안이
   * 없거나 사용량이 없는 하드웨어 대안은 목록에서 제외한다.
   */
  readonly hardwareTippingPoints?: readonly HardwareTippingPointDto[]
  readonly assumptions: readonly AssumptionDto[]
  /** 산정한 후보 조합이 없으면, 없다. */
  readonly recommendedMix?: RecommendedMixDto
  /** 감소액이 큰 순서로 최대 5개다. */
  readonly savingsOpportunities: readonly SavingsOpportunityDto[]
}
