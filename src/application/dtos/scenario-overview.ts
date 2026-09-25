import type {
  CalculationRecordDto,
  EvidenceDto,
  KnownIssueDto,
  PeriodDto,
} from '@/application/dtos/common'
import type {
  DataRequirement,
  QualityTier,
  RentalPricingCondition,
  ThroughputSource,
} from '@/application/dtos/scenario-input'

export interface WorkloadDemandDto {
  readonly periodId: string
  readonly employees: string
  readonly participationRate: string
  readonly users: string
  readonly monthlyInputTokens: string
  readonly monthlyOutputTokens: string
  readonly monthlyTotalTokens: string
  readonly evidence: EvidenceDto
}

export interface WorkloadOverviewDto {
  readonly workloadId: string
  readonly name: string
  readonly description: string
  /** 시나리오의 요구 품질 등급이다. null이면 품질 조건을 설정하지 않았다. */
  readonly requiredTier: QualityTier | null
  readonly defaultRequiredTier: QualityTier
  readonly dataRequirement: DataRequirement
  readonly demand: readonly WorkloadDemandDto[]
}

export interface OptionOverviewDto {
  readonly optionId: string
  readonly name: string
  readonly model: string
  readonly kind: 'api' | 'gpu'
  readonly channel?: 'closed' | 'open'
  readonly hosting?: 'hyperscaler' | 'neocloud' | 'on_premise'
  readonly hardware?: string
  readonly qualityTier: QualityTier
  readonly dataEnvironment: 'provider_managed' | 'self_managed'
  /** GPU 대안의 단가 조건이다. 구매 대안은 purchase다. */
  readonly pricingCondition?: RentalPricingCondition | 'purchase'
  /** 선택한 단가 조건의 단가가 있으면 true다. */
  readonly priced: boolean
  readonly boundary: Readonly<Record<string, 'calculated' | 'bundled' | 'excluded'>>
}

export interface ThroughputDto {
  readonly tokensPerGpuPerMonth: string
  readonly source: ThroughputSource
  readonly sourceRef?: string
  readonly measuredAt?: string
}

/** 시나리오 입력과 기준정보를 해석한 결과다. 모든 화면의 공통 머리글과 입력 패널에 사용한다. */
export interface ScenarioOverviewDto {
  readonly record: CalculationRecordDto
  readonly currency: string
  readonly sourceNote: string
  readonly pricingCondition: RentalPricingCondition
  readonly periods: readonly (PeriodDto & { readonly employees: string })[]
  readonly workloads: readonly WorkloadOverviewDto[]
  readonly options: readonly OptionOverviewDto[]
  readonly throughput: ThroughputDto
  readonly knownIssues: readonly KnownIssueDto[]
}
