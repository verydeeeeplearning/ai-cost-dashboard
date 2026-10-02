import type {
  ApiChannel,
  DataEnvironment,
  GpuBillingUnit,
  GpuHosting,
  ReadinessField,
  RecurringCost,
  RentalPricingCondition,
  SeatBilling,
  ThroughputSource,
  TokenPricing,
} from '@/domain/entities/deployment-option'
import type { DataRequirement, UsageMode } from '@/domain/entities/workload'
import type { CostComponent } from '@/domain/value-objects/cost-boundary'
import type { Decimal } from '@/domain/value-objects/decimal'
import type { QualityTier } from '@/domain/value-objects/quality-tier'
import type { PriceSelection } from '@/domain/platform/catalog/resolve-price'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'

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

interface WorkloadTemplateBase {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly requiredTier: SourcedValue<QualityTier>
  readonly dataRequirement: SourcedValue<DataRequirement>
  /** 사용 방식이다. 워크북에는 구분이 없으므로 업무 설명으로 분류하고, note에 분류 사유를 기록한다. */
  readonly usageMode: SourcedValue<UsageMode>
  readonly demandProfile: DemandProfileTemplate
}

/** 사용자 수를 직원 수 × 참여율로 계산하는 업무다. */
export interface ParticipationWorkloadTemplate extends WorkloadTemplateBase {
  /** 기간 ID별 참여율이다. */
  readonly participationRates: Readonly<Record<string, SourcedValue<Decimal>>>
}

/** 업무별 사용자 수를 정한 업무다. */
export interface UserCountWorkloadTemplate extends WorkloadTemplateBase {
  /** 기간 ID별 사용자 수다. */
  readonly users: Readonly<Record<string, SourcedValue<Decimal>>>
}

export type WorkloadTemplate = ParticipationWorkloadTemplate | UserCountWorkloadTemplate

/** 사용자 수 산정 기준이다. participation은 직원 수 × 참여율, users는 업무별 사용자 수다. */
export type UserBasis = 'participation' | 'users'

export function userBasisOf(template: WorkloadTemplate): UserBasis {
  return 'users' in template ? 'users' : 'participation'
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
  readonly priceSelection?: PriceSelection
  /** 입력과 출력은 별도 가격 개정이며, 실제 계산에 사용한 개정을 가리킨다. */
  readonly priceReferences?: {
    readonly modelId: string
    readonly inputPriceRevisionId: string
    readonly outputPriceRevisionId: string
  }
  readonly pricing: TokenPricing & {
    readonly note?: string
    readonly cache?: { readonly note?: string }
    readonly batch?: { readonly note?: string }
  }
  /** 응답 속도(사용자당 초당 토큰)다. 값이 없으면 미확인이며, note에 미확인 사유를 기록한다. */
  readonly responseSpeed?: ReadinessTemplateValue
}

/**
 * GPU 가격 선택의 조건과 월 과금 시간이다. priceSelection이 있으면 단가는 개정에서 읽는다.
 * 정적 단가를 사용하는 구형 대안만 pricePerGpu와 pricePerUnit 중 하나를 지정한다.
 */
export interface RentalPriceTemplate {
  readonly pricingCondition: RentalPricingCondition
  readonly pricePerGpu?: Decimal
  readonly pricePerUnit?: Decimal
  readonly commitmentMonths?: Decimal
  readonly upfrontPerUnit?: Decimal
  readonly billedHoursPerMonth?: Decimal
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
  readonly priceSelection?: PriceSelection
  readonly hosting: GpuHosting
  readonly hardware: string
  readonly gpusPerUnit: SourcedValue<Decimal>
  readonly acquisition: RentalTemplate | PurchaseTemplate
}

/** 결제 방식 하나의 좌석당 월 단가다. */
export interface SeatPriceTemplate {
  readonly billing: SeatBilling
  readonly pricePerSeatPerMonth: Decimal
  readonly sourceRef?: string
  readonly note?: string
}

/** 좌석형 구독 대안이다. 좌석 수는 사용자 수로 정하고, 요금제의 사용량 한도를 넘는 사용량은 산정하지 않는다. */
export interface SeatOptionTemplate extends OptionTemplateBase {
  readonly kind: 'seat'
  readonly priceSelection?: PriceSelection
  /** 최소 좌석 수다. 없으면 최소 좌석 수를 적용하지 않는다. */
  readonly minimumSeats?: SourcedValue<Decimal>
  /** 결제 방식별 좌석당 월 단가다. 목록에 없는 결제 방식의 단가는 미산정이다. */
  readonly prices: readonly SeatPriceTemplate[]
}

export type DeploymentOptionTemplate = ApiOptionTemplate | GpuOptionTemplate | SeatOptionTemplate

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

/** 업무 묶음과 관계없이 릴리스에 하나인 기본값이다. */
export interface ReleaseDefaults {
  readonly pricingCondition: RentalPricingCondition
  readonly crossover: CrossoverDefaults
}

/** 업무 묶음 하나를 적용한 기본값이다. 선택 조합과 기준안은 업무 묶음마다 다르다. */
export interface ScopedDefaults extends ReleaseDefaults {
  readonly selection: Readonly<Record<string, string>>
  readonly baselineSelection: Readonly<Record<string, string>>
}

/** 민감도 분석에서 가정 하나를 바꾸는 방법이다. */
export type AssumptionAdjustment =
  | { readonly kind: 'throughput_multiplier'; readonly factor: Decimal }
  | { readonly kind: 'employees_multiplier'; readonly factor: Decimal }
  | { readonly kind: 'participation_multiplier'; readonly factor: Decimal }
  | { readonly kind: 'users_multiplier'; readonly factor: Decimal }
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

/** 릴리스에 기록한 민감도 범위다. 범위를 적용하는 업무 묶음을 함께 기록한다. */
export interface ReleaseAssumptionRange extends AssumptionRange {
  readonly workloadSetIds: readonly string[]
}

export interface KnownIssue {
  readonly id: string
  readonly title: string
  readonly detail: string
  readonly refs: readonly string[]
}

/** 업무 묶음의 이름과 설명이다. 화면이 견적 방식을 고를 때 사용한다. */
export interface WorkloadSetSummary {
  readonly id: string
  readonly name: string
  readonly description: string
}

/**
 * 업무 묶음이다. 견적 방식 하나에 해당하며, 기간, 업무, 기본 선택 조합, 기준안이 묶음마다 다르다.
 * 예를 들어 전사 도입 계획은 3년 동안의 업무 4개를, 업무 단위 견적은 1년 동안의 세부 업무 8개를 산정한다.
 */
export interface WorkloadSet extends WorkloadSetSummary {
  readonly periods: readonly ReleasePeriod[]
  readonly workloads: readonly WorkloadTemplate[]
  readonly selection: Readonly<Record<string, string>>
  readonly baselineSelection: Readonly<Record<string, string>>
}

/** 기준정보에 기록한 환율이다. 릴리스 통화 1단위당 대상 통화 금액이다. */
export interface ExchangeRateTemplate {
  readonly currency: string
  readonly rate: Decimal
  /** 환율 기준일(YYYY-MM-DD)이다. */
  readonly asOf: string
  readonly sourceRef: string
  readonly note?: string
}

export interface ReleasePublication {
  readonly scope: ReferenceScope
  readonly basePublicReleaseId: string | null
  readonly contractPolicy: 'contract_required' | 'contract_then_public' | null
  readonly referenceRevisionIds: readonly string[]
}

interface ReleaseCommon {
  /** 검증한 발행 manifest의 모델 개정이다. 원문과 구형 가격을 다시 쓰지 않는다. */
  readonly modelRevisions?: readonly {
    readonly modelId: string
    readonly modelRevisionId: string
  }[]
  readonly releaseId: string
  readonly title: string
  readonly currency: string
  /** 가격 기준 시점이다. 가격 확인일이나 변환일과 구분한다. */
  readonly priceAsOf: string
  readonly verification: VerificationStatus
  readonly sourceNote: string
  readonly publication?: ReleasePublication
  readonly gpuSizing: GpuSizingRule
  readonly options: readonly DeploymentOptionTemplate[]
  /** 표시 통화 환산에 사용하는 환율이다. 목록에 있는 통화만 표시 통화로 선택할 수 있다. */
  readonly exchangeRates: readonly ExchangeRateTemplate[]
  readonly knownIssues: readonly KnownIssue[]
}

/** 기준정보 릴리스 하나다. 계산은 릴리스 하나를 고정하고, 업무 묶음 하나를 적용해 사용한다. */
export interface ReferenceRelease extends ReleaseCommon {
  /** 업무 묶음이다. 첫 번째 묶음이 기본 묶음이다. */
  readonly workloadSets: readonly WorkloadSet[]
  readonly defaults: ReleaseDefaults
  readonly assumptionRanges: readonly ReleaseAssumptionRange[]
}

/**
 * 업무 묶음 하나를 적용한 기준정보 릴리스다. 시나리오 계산은 이 형식을 사용한다. 기간, 업무, 기본 선택 조합,
 * 민감도 범위는 적용한 묶음의 값이고, 대안과 GPU 산정 규칙은 릴리스 공통 값이다.
 */
export interface ScopedRelease extends ReleaseCommon {
  readonly workloadSet: WorkloadSetSummary
  /** 릴리스의 모든 업무 묶음이다. 순서는 릴리스의 순서를 따른다. */
  readonly workloadSets: readonly WorkloadSetSummary[]
  readonly periods: readonly ReleasePeriod[]
  readonly workloads: readonly WorkloadTemplate[]
  readonly defaults: ScopedDefaults
  readonly assumptionRanges: readonly AssumptionRange[]
}

export interface ReleaseSummary {
  readonly releaseId: string
  readonly title: string
  readonly priceAsOf: string
  /** 철회한 버전의 대체 버전이다. 철회하지 않은 버전과 번들 버전에는 없다. */
  readonly withdrawal?: { readonly replacementReleaseId: string }
}
