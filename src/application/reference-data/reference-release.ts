import type {
  ApiChannel,
  DataEnvironment,
  GpuBillingUnit,
  GpuHosting,
  ReadinessField,
  RecurringCost,
  RentalPricingCondition,
  ThroughputSource,
  TokenPricing,
} from '@/domain/entities/deployment-option'
import type { DataRequirement } from '@/domain/entities/workload'
import type { CostComponent } from '@/domain/value-objects/cost-boundary'
import type { Decimal } from '@/domain/value-objects/decimal'
import type { QualityTier } from '@/domain/value-objects/quality-tier'

/** 기준정보 값과 그 원본 위치다. 워크북 값은 셀 주소를 sourceRef에 기록한다. */
export interface SourcedValue<T> {
  readonly value: T
  readonly sourceRef?: string
  readonly note?: string
}

/** 기준정보 값의 검증 상태다. 최초 릴리스의 워크북 값은 모두 unverified다. */
export type VerificationStatus = 'unverified' | 'verified'

export interface ReleasePeriod {
  readonly periodId: string
  readonly label: string
  readonly months: SourcedValue<Decimal>
  readonly employees: SourcedValue<Decimal>
}

export interface DemandProfileTemplate {
  readonly requestsPerUserPerDay: SourcedValue<Decimal>
  readonly inputTokensPerRequest: SourcedValue<Decimal>
  readonly outputTokensPerRequest: SourcedValue<Decimal>
  readonly multiplier: SourcedValue<Decimal>
  readonly workingDaysPerMonth: SourcedValue<Decimal>
}

export interface WorkloadTemplate {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly requiredTier: SourcedValue<QualityTier>
  readonly dataRequirement: SourcedValue<DataRequirement>
  readonly demandProfile: DemandProfileTemplate
  /** 기간 ID별 참여율이다. */
  readonly participationRates: Readonly<Record<string, SourcedValue<Decimal>>>
}

/** 운영 준비 조건 값 하나다. 값이 없으면 미확인이며, note에 미확인 사유를 기록한다. */
export interface ReadinessTemplateValue {
  readonly value?: Decimal
  readonly sourceRef?: string
  readonly note?: string
}

/** 대안의 운영 준비 조건이다. 지정하지 않은 항목은 미확인이다. */
export type ReadinessTemplate = Readonly<Partial<Record<ReadinessField, ReadinessTemplateValue>>>

/** 반복 비용과 그 원본 위치다. note에는 워크북 값을 옮길 때 단순화한 내용을 기록한다. */
export type RecurringCostTemplate = RecurringCost & { readonly note?: string }

interface OptionTemplateBase {
  readonly id: string
  readonly name: string
  /** 대안이 사용하는 모델 이름이다. 표시와 근거 확인에만 사용한다. */
  readonly model: string
  readonly qualityTier: QualityTier
  readonly dataEnvironment: DataEnvironment
  readonly recurringCosts: readonly RecurringCostTemplate[]
  readonly bundledComponents: readonly CostComponent[]
  /** 운영 준비 조건이다. GPU 임대 대안의 약정 기간은 단가 조건으로 정하므로 값을 두지 않는다. */
  readonly readiness?: ReadinessTemplate
}

export interface ApiOptionTemplate extends OptionTemplateBase {
  readonly kind: 'api'
  readonly channel: ApiChannel
  readonly pricing: TokenPricing & { readonly note?: string }
  /** 응답 속도(사용자당 초당 토큰)다. 값이 없으면 미확인이며, note에 미확인 사유를 기록한다. */
  readonly responseSpeed?: ReadinessTemplateValue
}

/** 단가 조건 하나의 GPU 단가다. pricePerGpu와 pricePerUnit 중 하나를 지정한다. */
export interface RentalPriceTemplate {
  readonly pricingCondition: RentalPricingCondition
  readonly pricePerGpu?: Decimal
  readonly pricePerUnit?: Decimal
  readonly sourceRef?: string
  readonly note?: string
}

export interface RentalTemplate {
  readonly kind: 'rental'
  readonly billingUnit: GpuBillingUnit
  /** 단가 조건별 단가다. 목록에 없는 단가 조건의 단가는 미산정이다. */
  readonly prices: readonly RentalPriceTemplate[]
}

export interface PurchaseTemplate {
  readonly kind: 'purchase'
  readonly pricePerGpu?: Decimal
  readonly pricePerUnit?: Decimal
  readonly sourceRef?: string
  readonly note?: string
}

export interface GpuOptionTemplate extends OptionTemplateBase {
  readonly kind: 'gpu'
  readonly hosting: GpuHosting
  readonly hardware: string
  readonly gpusPerUnit: SourcedValue<Decimal>
  readonly acquisition: RentalTemplate | PurchaseTemplate
}

export type DeploymentOptionTemplate = ApiOptionTemplate | GpuOptionTemplate

/** 모든 GPU 대안에 같게 적용하는 GPU 산정 규칙이다. */
export interface GpuSizingRule {
  readonly headroomFactor: SourcedValue<Decimal>
  readonly throughput: SourcedValue<Decimal> & { readonly source: ThroughputSource }
  /** 월 평균 가동률이다. 측정한 초당 처리량을 GPU당 월 처리량으로 바꿀 때 쓴다. */
  readonly utilization: SourcedValue<Decimal>
}

export interface CrossoverDefaults {
  readonly selfHostOptionId: string
  readonly minMonthlyTokens: Decimal
  readonly maxMonthlyTokens: Decimal
  readonly chartPoints: number
  readonly thresholdStep: Decimal
  readonly maxThroughput: Decimal
  /** 자체 운영 월 비용에 더하는 운영 고정비의 기본값이다. */
  readonly operatingCosts: readonly RecurringCostTemplate[]
}

export interface ReleaseDefaults {
  readonly pricingCondition: RentalPricingCondition
  readonly selection: Readonly<Record<string, string>>
  readonly baselineSelection: Readonly<Record<string, string>>
  readonly crossover: CrossoverDefaults
}

/** 민감도 분석에서 가정 하나를 바꾸는 방법이다. */
export type AssumptionAdjustment =
  | { readonly kind: 'throughput_multiplier'; readonly factor: Decimal }
  | { readonly kind: 'employees_multiplier'; readonly factor: Decimal }
  | { readonly kind: 'participation_multiplier'; readonly factor: Decimal }
  | {
      readonly kind: 'workload_tokens'
      readonly workloadId: string
      readonly inputTokensPerRequest: Decimal
      readonly outputTokensPerRequest: Decimal
    }

export interface AssumptionRange {
  readonly assumptionId: string
  readonly label: string
  readonly note: string
  readonly sourceRef?: string
  readonly low: AssumptionAdjustment
  readonly high: AssumptionAdjustment
}

export interface KnownIssue {
  readonly id: string
  readonly title: string
  readonly detail: string
  readonly refs: readonly string[]
}

/** 기준정보 릴리스 하나다. 계산은 릴리스 하나를 고정해 사용한다. */
export interface ReferenceRelease {
  readonly releaseId: string
  readonly title: string
  readonly currency: string
  /** 가격 기준 시점이다. 가격 확인일이나 변환일과 구분한다. */
  readonly priceAsOf: string
  readonly verification: VerificationStatus
  readonly sourceNote: string
  readonly periods: readonly ReleasePeriod[]
  readonly workloads: readonly WorkloadTemplate[]
  readonly gpuSizing: GpuSizingRule
  readonly options: readonly DeploymentOptionTemplate[]
  readonly defaults: ReleaseDefaults
  readonly assumptionRanges: readonly AssumptionRange[]
  readonly knownIssues: readonly KnownIssue[]
}

export interface ReleaseSummary {
  readonly releaseId: string
  readonly title: string
  readonly priceAsOf: string
}
