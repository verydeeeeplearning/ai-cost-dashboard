import type {
  CalculationRecordDto,
  CostValueDto,
  EvidenceDto,
  MoneyDto,
} from '@/application/dtos/common'
import type {
  QualityTier,
  RentalPricingCondition,
  ScenarioInput,
} from '@/application/dtos/scenario-input'

/** 기본 가격의 가격 지역이다. default는 기존 가격 목록(대부분 미국 지역)이고, asia는 서울·도쿄·싱가포르다. */
export type PriceRegionDto = 'default' | 'asia'

/** 가격 지역 조작 값의 허용 값이다. */
export const PRICE_REGIONS: readonly PriceRegionDto[] = Object.freeze(['default', 'asia'])

/** 하드웨어 1종의 조작 값이다. 값을 비우면, 가격 선택 규칙과 곡선 선택 규칙의 기본값을 사용한다. */
export interface HardwareSettings {
  /** 사용할 구성의 곡선 ID다. 지정하지 않으면, 운영점에서 처리량이 가장 높은 구성의 곡선이다. */
  readonly curveId?: string
  /** 조직 견적(GPU 1개 시간당, 기준정보 통화)이다. 있으면, 다른 가격보다 먼저 사용한다. */
  readonly orgQuote?: string
  /** 사용자가 선택한 가격 목록 항목이다. */
  readonly entryId?: string
  /** 공개 가격이 없을 때 참고 추정가를 사용한다(H4). */
  readonly useReference?: boolean
  /** 임대 단위(한 번에 임대하는 GPU 수)다. 하드웨어의 임대 단위 중 하나여야 한다. */
  readonly gpusPerUnit?: string
}

/** GPU 하드웨어 비교 화면의 조작 값이다. 값을 비우면, 시나리오와 기준정보의 기본값을 사용한다. */
export interface HardwareComparisonSettings {
  /** 사용자가 고른 구체 API 비교 기준이다. 자동 최저가 선택으로 대체하지 않는다. */
  readonly apiOptionId?: string
  /** 대상 업무다. 지정하지 않으면, 마지막 기간의 사용량이 있는 첫 업무다. */
  readonly workloadId?: string
  /** InferenceX 모델 키다. 지정하지 않으면, 대상 업무의 요구 등급을 충족하는 첫 후보 모델이다. */
  readonly modelKey?: string
  /** 측정 시나리오 ID다. 지정하지 않으면, 업무 길이에 가장 가까운 고정 길이 시나리오다. */
  readonly scenarioId?: string
  /** 정밀도다. 지정하지 않으면, 측정 하드웨어가 가장 많은 정밀도다. */
  readonly precision?: string
  /** 운영점(사용자당 초당 토큰)이다. 지정하지 않으면, 업무의 응답 속도 목표, 목표가 없으면, 기본 운영점이다. */
  readonly operatingPoint?: string
  /** 월 토큰 사용량이다. 지정하지 않으면, 대상 업무의 마지막 기간 사용량이다. */
  readonly monthlyTokens?: string
  readonly utilization?: string
  readonly headroomFactor?: string
  /** 자체 운영의 월 운영 고정비다. 지정하지 않으면, 기준정보의 운영 고정비다. */
  readonly operatingCostPerMonth?: string
  /**
   * 기본 가격(공개 온디맨드 중앙값)을 계산하는 가격 지역이다. 지정하지 않으면, default(아시아 지역 가격을 제외한 기존
   * 목록)이고, asia는 서울·도쿄·싱가포르 지역과 모든 지역 공통 가격이다. 공유 주소의 값이므로 문자열로 받고 검사한다.
   */
  readonly priceRegion?: string
  /** 하드웨어 ID별 조작 값이다. */
  readonly hardware?: Readonly<Record<string, HardwareSettings>>
}

export interface BenchmarkModelOptionDto {
  readonly key: string
  readonly name: string
  readonly qualityTier: QualityTier
}

export interface HardwareWorkloadOptionDto {
  readonly id: string
  readonly name: string
  /** 마지막 기간의 월 토큰 사용량이다. */
  readonly monthlyTokens: string
  /** 응답 속도 목표(사용자당 초당 토큰)다. 목표가 없으면, 없다. */
  readonly responseTarget?: string
}

/** 사용한 측정 시나리오와 업무 길이의 차이다. approximated이면, 업무 길이와 측정 길이가 다른 근사값이다(D2). */
export interface MeasuredScenarioDto {
  readonly id: string
  readonly isl: number
  readonly osl: number
  readonly approximated: boolean
  /** 로그 거리다. 0이면, 같은 길이다. */
  readonly distance: number
  readonly workload: { readonly inputTokens: string; readonly outputTokens: string }
  readonly selection: 'length_match' | 'input'
}

/** 곡선 측정점 1개와 지표 3개다. 비용 지표는 기준정보 통화(USD) 기준이고, 가격이 없으면, 없다. */
export interface CurvePointDto {
  readonly interactivity: string
  readonly throughputPerGpu: string
  readonly costPerMillion?: string
  readonly tokensPerDollar?: string
  readonly concurrency: number
  readonly runUrl?: string
}

/** 곡선의 측정 구성이다. */
export interface CurveConfigDto {
  readonly id: string
  readonly framework: string
  readonly specDecoding: string
  readonly disaggregated: boolean
  /** 측정일(YYYY-MM-DD)이다. */
  readonly date: string
  readonly range: { readonly min: string; readonly max: string }
}

export interface HardwareCurveDto extends CurveConfigDto {
  readonly image?: string
  readonly runUrl?: string
  /** 발행한 성능 개정의 ID다. 발행 릴리스 스냅숏의 곡선에만 있다(2C 5-7). */
  readonly revisionId?: string
  readonly points: readonly CurvePointDto[]
  readonly dominatedCount: number
  readonly reducedCount: number
  /** 측정점 수, GPU 단가, 가격 출처, 길이 근사의 근거다. */
  readonly evidence: EvidenceDto
}

/** 가격 목록 항목이다. hourlyPerGpu는 기준정보 통화의 GPU 1개 시간당 가격이다. */
export interface GpuPriceEntryDto {
  readonly id: string
  readonly provider: string
  readonly product: string
  readonly pricingCondition?: string
  readonly hourlyPerGpu: string
  readonly gpusPerUnit: string
  readonly source: 'public_list' | 'reference_estimate'
  readonly sourceRef: string
  readonly asOf: string
  readonly note?: string
  /** 가격의 클라우드 지역 코드다. 모든 지역 공통 가격은 global이고, 지역을 공개하지 않은 가격은 없다. */
  readonly region?: string
  /** 지역이 아시아 가격 기준 도시(서울, 도쿄, 싱가포르)이면, 도시다. */
  readonly asiaCity?: 'seoul' | 'tokyo' | 'singapore'
}

/** 계산에 사용한 가격이다. rule은 가격 선택 규칙이고, 항목에서 가져온 가격이면, entry가 있다. */
export interface AppliedGpuPriceDto {
  readonly rule: 'org_quote' | 'chosen_entry' | 'public_median' | 'reference_estimate'
  readonly source: 'org_quote' | 'public_list' | 'reference_estimate'
  readonly hourlyPerGpu: string
  readonly entry?: GpuPriceEntryDto
}

export type HardwareOperatingDto =
  | {
      readonly status: 'calculated' | 'price_required'
      /** 운영점의 GPU당 초당 처리량이다. 추정 처리량 하드웨어는 없다. */
      readonly throughputPerGpu?: string
      readonly interpolated: boolean
      readonly monthlyThroughputPerGpu: string
      readonly requiredGpus: string
      readonly provisionedGpus: string
      /** 가격이 있을 때만 있다. */
      readonly monthlyGpuCost?: MoneyDto
      /** GPU 비용과 운영 고정비의 합이다. 가격이 있을 때만 있다. */
      readonly monthlyTotal?: MoneyDto
      /** 운영점 처리량, GPU당 월 처리량, GPU 수, GPU 임대 비용 순서의 근거다. */
      readonly evidence: readonly EvidenceDto[]
    }
  | {
      readonly status: 'out_of_range'
      readonly range: { readonly min: string; readonly max: string }
    }

export interface HardwareRowDto {
  readonly hardwareId: string
  readonly name: string
  readonly vendor: 'nvidia' | 'amd'
  readonly memoryGb: string
  readonly rentalUnits: readonly string[]
  readonly gpusPerUnit: string
  /** curve는 공개 벤치마크 측정 곡선, estimate는 기준정보·시나리오의 추정 월 처리량이다. */
  readonly measurement: 'curve' | 'estimate'
  /** estimate이면, GPU당 월 처리량(가동률 반영)과 처리량 출처다. */
  readonly estimate?: { readonly tokensPerGpuPerMonth: string; readonly source: string }
  readonly curve?: HardwareCurveDto
  /** 같은 조건의 구성별 곡선이다. 사용자가 구성을 바꿀 때 사용한다. */
  readonly curveOptions: readonly CurveConfigDto[]
  readonly curveSelection?: 'best_at_operating_point' | 'input'
  readonly approximated: boolean
  readonly price?: AppliedGpuPriceDto
  readonly priceEntries: readonly GpuPriceEntryDto[]
  /**
   * 참고 추정가 적용을 제공하면, true다. 참고 추정가 항목이 있고, 공개 온디맨드 가격이 없을 때다. 공개 가격이 있으면,
   * 참고 추정가는 가격 항목(priceEntries)에서 직접 선택한다.
   */
  readonly referenceAvailable: boolean
  readonly operating: HardwareOperatingDto
}

/** 응답 속도 구간과 해당 구간의 최저 비용 하드웨어다. 가격이 있는 측정 하드웨어가 없는 구간은 null이다. */
export interface EnvelopeSegmentDto {
  readonly hardwareId: string | null
  readonly from: string
  readonly to: string
}

export interface CostCrossingDto {
  readonly interactivity: string
  readonly from: string
  readonly to: string
}

/** 같은 등급의 API 대안 중 대상 업무의 월 비용이 가장 낮은 대안이다. */
export interface ApiBaselineDto {
  readonly optionId: string
  readonly name: string
  readonly qualityTier: QualityTier
  readonly cost: CostValueDto
  readonly evidence: readonly EvidenceDto[]
}

export interface HardwareComparisonViewDto {
  readonly costBasis?: 'workload_reference'
  readonly record: CalculationRecordDto
  readonly source: {
    readonly name: string
    readonly snapshotId: string
    readonly contentHash: string
    readonly apiVersion: string
    /** 조회일(YYYY-MM-DD)이다. */
    readonly retrievedAt: string
  }
  readonly priceCatalog: { readonly catalogId: string; readonly sourceNote: string }
  /** 기본 가격을 계산한 가격 지역이다. */
  readonly priceRegion: PriceRegionDto
  readonly currency: string
  readonly models: readonly BenchmarkModelOptionDto[]
  readonly model: BenchmarkModelOptionDto
  readonly workloads: readonly HardwareWorkloadOptionDto[]
  readonly workloadId: string
  /** 모델의 고정 길이 측정 시나리오 ID다. */
  readonly scenarios: readonly string[]
  readonly scenario: MeasuredScenarioDto
  /** 모델과 시나리오의 측정 정밀도다. 사전 순서다. */
  readonly precisions: readonly string[]
  readonly precision: string
  readonly operatingPoint: string
  /** common_range는 모든 하드웨어의 측정 범위에 포함되는 가장 낮은 정수 응답 속도다. */
  readonly operatingPointSource: 'input' | 'workload_target' | 'common_range' | 'default'
  readonly monthlyTokens: string
  readonly utilization: string
  readonly headroomFactor: string
  readonly operatingCostPerMonth: MoneyDto
  /** 측정 하드웨어는 스냅숏 순서이고, 추정 처리량 하드웨어(A100)는 마지막이다. */
  readonly hardware: readonly HardwareRowDto[]
  readonly envelope: readonly EnvelopeSegmentDto[]
  readonly crossings: readonly CostCrossingDto[]
  /** 같은 등급의 API 대안이 없으면, 없다. */
  readonly apiBaseline?: ApiBaselineDto
}

/** 비교 화면의 하드웨어를 업무에 적용하는 요청이다. settings는 비교 화면의 현재 조작 값이다. */
export interface ApplyHardwareRequest {
  readonly hardwareId: string
  readonly settings: HardwareComparisonSettings
}

/** 비교 화면의 하드웨어를 업무에 적용한 결과다. 화면은 scenario로 시나리오를 바꾸고, 다른 화면을 다시 계산한다. */
export interface AppliedHardwareOptionDto<T = ScenarioInput> {
  readonly scenario: T
  readonly optionId: string
  /** 계산 모델의 대안 이름이다. 예를 들어 'NeoCloud GPU · B200'이다. */
  readonly optionName: string
  readonly workloadId: string
  /**
   * 시나리오에 저장한 운영점(사용자당 초당 토큰)이다. 대상 업무에 응답 속도 목표가 있으면, 화면의 운영점 대신 목표
   * 응답 속도이고, operatingPointSource는 workload_target이다.
   */
  readonly operatingPoint: string
  readonly operatingPointSource: HardwareComparisonViewDto['operatingPointSource']
  /**
   * 가격의 단가 조건이 시나리오의 단가 조건과 다르면, 단가 조건 2개다. 추천 조합과 절감 기회는 적용한 대안을 후보로
   * 사용하지 않고, 적용한 대안을 단가 조건이 다른 GPU 임대 대안과 함께 선택하면, 요약은 결론 대신 비교만 표시한다.
   */
  readonly pricingConditionMismatch?: {
    readonly price: RentalPricingCondition
    readonly scenario: RentalPricingCondition
  }
}
