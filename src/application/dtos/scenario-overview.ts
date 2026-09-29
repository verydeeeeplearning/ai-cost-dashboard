import type {
  CalculationRecordDto,
  EvidenceDto,
  KnownIssueDto,
  MoneyDto,
  PeriodDto,
} from '@/application/dtos/common'
import type {
  DataRequirement,
  DemandProfileField,
  GpuPriceSource,
  QualityTier,
  RentalPricingCondition,
  ThroughputSource,
} from '@/application/dtos/scenario-input'
import type { ReadinessField } from '@/domain/entities/deployment-option'
import type { GpuVendor } from '@/domain/value-objects/gpu-hardware'

export type { GpuVendor, ReadinessField }

// 화면이 운영 준비 조건 항목을 나열할 때 사용한다. 화면은 Domain 계층을 직접 가져오지 않는다.
export { READINESS_FIELDS } from '@/domain/entities/deployment-option'

export interface WorkloadDemandDto {
  readonly periodId: string
  readonly employees: string
  /** 참여율이다. 업무별 사용자 수를 정한 업무에는 없다. */
  readonly participationRate?: string
  readonly users: string
  readonly monthlyInputTokens: string
  readonly monthlyOutputTokens: string
  readonly monthlyTotalTokens: string
  readonly evidence: EvidenceDto
}

/** 업무 수요 가정 하나다. value는 계산에 사용한 값이고, defaultValue는 기준정보 값이다. */
export interface DemandAssumptionDto {
  readonly value: string
  readonly defaultValue: string
  /** 기준정보 값의 원본 위치다. */
  readonly sourceRef?: string
  /** 기준정보 값과 다른 값을 입력했으면 true다. */
  readonly userInput: boolean
}

/** 응답 속도 목표다. 응답 속도(사용자당 초당 토큰)는 출력 토큰 수 ÷ 완료 시간(초)이다. */
export interface ResponseTargetDto {
  readonly outputTokens: string
  readonly completionSeconds: string
  readonly interactivity: string
}

/** 사용자 수 산정 기준이다. participation은 직원 수 × 참여율, users는 업무별 사용자 수다. */
export type UserBasisDto = 'participation' | 'users'

/** 업무의 사용 방식이다. interactive는 사람이 직접 사용하는 업무, automated는 시스템이 실행하는 업무다. */
export type UsageModeDto = 'interactive' | 'automated'

/** 좌석형 구독의 결제 방식이다. */
export type SeatBillingDto = 'monthly' | 'annual'

/** 기준정보 값과 그 설명이다. */
export interface SourcedTextDto<T extends string> {
  readonly value: T
  readonly sourceRef?: string
  readonly note?: string
}

/** 좌석형 구독 조건이다. */
export interface SeatSubscriptionDto {
  /** 단가 조건으로 정한 결제 방식이다. 1년 이상 약정이면 연 결제, 그 밖에는 월 결제다. */
  readonly billing: SeatBillingDto
  /** 결제 방식을 정한 시나리오의 단가 조건이다. */
  readonly pricingCondition: RentalPricingCondition
  /** 결제 방식별 좌석당 월 단가다. 기준정보에 단가가 없는 결제 방식은 목록에 없다. */
  readonly prices: readonly {
    readonly billing: SeatBillingDto
    readonly pricePerSeatPerMonth: MoneyDto
    readonly sourceRef?: string
    readonly note?: string
  }[]
  /** 최소 좌석 수다. 없으면 최소 좌석 수를 적용하지 않는다. */
  readonly minimumSeats?: SourcedTextDto<string>
}

/** 업무 묶음(견적 방식)의 이름과 설명이다. */
export interface WorkloadSetDto {
  readonly id: string
  readonly name: string
  readonly description: string
}

export interface WorkloadOverviewDto {
  readonly workloadId: string
  readonly name: string
  readonly description: string
  readonly userBasis: UserBasisDto
  /** 시나리오의 요구 품질 등급이다. null이면 품질 조건을 설정하지 않았다. */
  readonly requiredTier: QualityTier | null
  readonly defaultRequiredTier: QualityTier
  readonly dataRequirement: DataRequirement
  /** 사용 방식과 분류 사유다. 좌석형 대안은 사람이 직접 사용하는 업무에만 적용한다. */
  readonly usageMode: SourcedTextDto<UsageModeDto>
  /** 1인당 요청 수, 요청당 토큰, 배수, 월 근무일 가정이다. */
  readonly demandProfile: Readonly<Record<DemandProfileField, DemandAssumptionDto>>
  /** 응답 속도 목표다. 없으면 응답 속도 조건을 확인하지 않는다. */
  readonly responseTarget?: ResponseTargetDto
  readonly demand: readonly WorkloadDemandDto[]
}

/**
 * 운영 준비 조건 항목 하나다. 값이 없으면 미확인(unknown)이고, note에 미확인 사유나 값의 설명을 기록한다.
 * 미확인 항목의 sourceRef는 값 대신 참고할 수 있는 관련 자료의 원본 위치다.
 */
export type ReadinessDto =
  | {
      readonly status: 'known'
      readonly value: string
      readonly sourceRef?: string
      readonly note?: string
    }
  | { readonly status: 'unknown'; readonly sourceRef?: string; readonly note?: string }

/** 하드웨어 대안의 가격이다. 시간당 가격은 기준정보 통화의 GPU 1개 가격이며, 대안을 추가할 때의 값이다. */
export interface HardwarePriceDto {
  readonly hourlyPerGpu: MoneyDto
  readonly source: GpuPriceSource
  readonly pricingCondition: RentalPricingCondition
  /** 가격 목록 항목 ID다. 조직 견적은 없다. */
  readonly entryId?: string
  readonly sourceRef?: string
  /** 가격의 조회일(YYYY-MM-DD) 또는 기준 월(YYYY-MM)이다. */
  readonly asOf?: string
}

/** 하드웨어 대안을 업무 1개에 적용한 측정 곡선이다. */
export interface HardwareWorkloadCurveDto {
  readonly workloadId: string
  readonly curveId: string
  /** 계산에 사용한 운영점(사용자당 초당 토큰)이다. */
  readonly operatingPoint: string
  /** workload_target은 업무의 응답 속도 목표이고, input은 대안에 저장한 운영점이다. */
  readonly operatingPointSource: 'workload_target' | 'input'
  /** 곡선의 측정 범위(사용자당 초당 토큰)다. */
  readonly range: { readonly min: string; readonly max: string }
  /** 곡선의 측정 길이(요청당 입력·출력 토큰)다. */
  readonly measuredLength: { readonly isl: number; readonly osl: number }
  /** 업무의 요청당 입력·출력 토큰이 측정 길이와 달라 가장 가까운 측정 시나리오를 사용했으면, true다(D2). */
  readonly approximated: boolean
  /** 측정일(YYYY-MM-DD)이다. */
  readonly measuredAt: string
  readonly runUrl?: string
  /** 곡선의 출처 문구다. 스냅숏의 출처와 ID, 하드웨어 구성, 측정 길이, 측정일이다. */
  readonly sourceRef: string
}

/** GPU 하드웨어 비교에서 추가한 대안의 하드웨어, 가격, 측정 출처다. */
export interface HardwareOptionDto {
  readonly hardwareId: string
  readonly vendor: GpuVendor
  /** InferenceX 모델 키다. */
  readonly modelKey: string
  readonly precision: string
  /** 한 번에 임대하는 GPU 수다. */
  readonly gpusPerUnit: string
  readonly price: HardwarePriceDto
  /**
   * 측정 곡선을 읽은 벤치마크 스냅숏이다. contentHash는 시나리오에 고정한 스냅숏 내용 해시이고, retrievedAt은
   * 조회일(YYYY-MM-DD)이다.
   */
  readonly snapshot: {
    readonly name: string
    readonly snapshotId: string
    readonly contentHash: string
    readonly retrievedAt: string
  }
  /** 곡선을 적용한 업무다. 업무 순서를 따른다. */
  readonly workloads: readonly HardwareWorkloadCurveDto[]
}

export interface OptionOverviewDto {
  readonly optionId: string
  readonly name: string
  readonly model: string
  readonly kind: 'api' | 'gpu' | 'seat'
  readonly channel?: 'closed' | 'open'
  readonly hosting?: 'hyperscaler' | 'neocloud' | 'on_premise'
  readonly hardware?: string
  readonly qualityTier: QualityTier
  readonly dataEnvironment: 'provider_managed' | 'self_managed'
  /** GPU 대안의 단가 조건이다. 구매 대안은 purchase다. */
  readonly pricingCondition?: RentalPricingCondition | 'purchase'
  /** 좌석형 대안의 구독 조건이다. */
  readonly subscription?: SeatSubscriptionDto
  /** 선택한 단가 조건의 단가가 있으면 true다. */
  readonly priced: boolean
  readonly boundary: Readonly<Record<string, 'calculated' | 'bundled' | 'excluded'>>
  /** API의 업무별 셀 금액에 대안 고정비 배분액이 포함되는지다. */
  readonly fixedCostAllocation?: boolean
  /** 필요 인력(FTE), 도입 기간(주), 약정 기간(개월)이다. */
  readonly readiness: Readonly<Record<ReadinessField, ReadinessDto>>
  /**
   * 대안이 제공할 수 있는 최대 응답 속도(사용자당 초당 토큰)다. API 대안은 기준정보 값이고, GPU 대안은
   * 처리량 곡선의 최대 응답 속도다. 좌석형 대안은 값이 없다. 값이 없으면 응답 속도 목표가 있는 업무에서 확인
   * 필요로 표시한다. 하드웨어 대안은 업무마다 곡선이 다르므로, 값이 없고, 업무별 측정 범위를 hardwareOption에 기록한다.
   */
  readonly responseSpeed: ReadinessDto
  /** GPU 하드웨어 비교에서 추가한 대안이면, 하드웨어, 가격, 측정 출처다. 기준정보 대안에는 없다. */
  readonly hardwareOption?: HardwareOptionDto
}

export interface ThroughputDto {
  readonly tokensPerGpuPerMonth: string
  readonly source: ThroughputSource
  readonly sourceRef?: string
  readonly measuredAt?: string
  /** 응답 속도별 GPU당 월 처리량이다. 응답 속도가 낮은 순서다. */
  readonly curve?: readonly {
    readonly interactivity: string
    readonly tokensPerGpuPerMonth: string
  }[]
}

/** 하드웨어 대안의 측정 곡선으로 사용량 구성 전체를 처리하는 GPU당 월 처리량이다. */
export interface MeasuredThroughputDto {
  /** 업무별 처리량을 월 토큰 비중으로 가중한 조화 평균(GPU당 월 토큰)이다. */
  readonly tokensPerGpuPerMonth: string
  /** 업무 길이와 측정 길이가 다른 곡선을 사용했으면, true다(D2). */
  readonly approximated: boolean
}

/** 기준정보에 기록한 환율이다. 기준정보 통화 1단위당 대상 통화 금액이다. */
export interface ExchangeRateDto {
  readonly currency: string
  readonly rate: string
  readonly asOf: string
  readonly sourceRef: string
  readonly note?: string
}

/** 시나리오 입력과 기준정보를 해석한 결과다. 모든 화면의 공통 머리글과 입력 패널에 사용한다. */
export interface ScenarioOverviewDto {
  readonly record: CalculationRecordDto
  /** 기준정보 통화다. 입력 칸의 금액(예산, 운영 고정비)은 이 통화로 입력한다. */
  readonly currency: string
  readonly sourceNote: string
  /** 시나리오에 적용한 업무 묶음이다. */
  readonly workloadSet: WorkloadSetDto
  /** 릴리스의 모든 업무 묶음이다. 화면이 견적 방식을 바꿀 때 사용한다. */
  readonly workloadSets: readonly WorkloadSetDto[]
  readonly pricingCondition: RentalPricingCondition
  readonly periods: readonly (PeriodDto & { readonly employees: string })[]
  readonly workloads: readonly WorkloadOverviewDto[]
  readonly options: readonly OptionOverviewDto[]
  readonly throughput: ThroughputDto
  /** 표시 통화로 선택할 수 있는 통화의 환율이다. */
  readonly exchangeRates: readonly ExchangeRateDto[]
  readonly knownIssues: readonly KnownIssueDto[]
}
