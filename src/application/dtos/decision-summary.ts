import type {
  CalculationRecordDto,
  CostValueDto,
  MoneyDto,
  RatioDto,
} from '@/application/dtos/common'
import type { ComparabilityDto } from '@/application/dtos/mix-view'
import type { ThroughputDto } from '@/application/dtos/scenario-overview'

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

/** 의사결정 요약 화면(시안 A)의 표시 데이터다. */
export interface DecisionSummaryDto {
  readonly record: CalculationRecordDto
  readonly statements: readonly DecisionStatementDto[]
  readonly comparability: ComparabilityDto
  readonly workloadsWithoutQualityCondition: readonly string[]
  readonly budget: {
    readonly periods: readonly {
      readonly periodId: string
      readonly total: CostValueDto
      readonly cumulative: CostValueDto
    }[]
    readonly cumulative: CostValueDto
  }
  readonly savings: {
    readonly baselineCumulative: CostValueDto
    readonly difference: CostValueDto
    readonly changeRate: RatioDto
  }
  readonly tippingPoint?: TippingPointDto
  readonly assumptions: readonly AssumptionDto[]
}
