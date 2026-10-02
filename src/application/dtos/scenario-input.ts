import type { RentalPricingCondition, ThroughputSource } from '@/domain/entities/deployment-option'
import type { DataRequirement, DemandProfileField } from '@/domain/entities/workload'
import type { ExperimentKind } from '@/domain/services/experiment'
import type { GpuPriceSource } from '@/domain/services/hardware-comparison'
import type { QualityTier } from '@/domain/value-objects/quality-tier'
import type { ModelPerformanceMetricId } from '@/application/reference-data/model-performance-snapshot'

export type {
  DataRequirement,
  DemandProfileField,
  ExperimentKind,
  GpuPriceSource,
  QualityTier,
  RentalPricingCondition,
  ThroughputSource,
}

// 화면이 선택지를 만들 때 사용하는 허용 값 목록이다. 화면은 Domain 계층을 직접 가져오지 않는다.
export { RENTAL_PRICING_CONDITIONS, THROUGHPUT_SOURCES } from '@/domain/entities/deployment-option'
export { DATA_REQUIREMENTS, DEMAND_PROFILE_FIELDS } from '@/domain/entities/workload'
export { EXPERIMENT_KINDS } from '@/domain/services/experiment'
export { QUALITY_TIERS } from '@/domain/value-objects/quality-tier'
export { GPU_PRICE_SOURCES } from '@/domain/services/hardware-comparison'

/** 하드웨어 대안이 있고 외부 참조·새 의사결정 필드가 없는 입력의 버전이다. */
export const SCENARIO_SCHEMA_VERSION = 4

/**
 * 하드웨어 대안이 없는 시나리오의 버전이다. 하드웨어 대안이 없는 형식 4는 형식 3과 계산 의미가 같으므로, 형식 3으로
 * 저장하고, 계산 키를 만든다. 따라서 형식 1·2·3 시나리오의 계산 키와 결과 해시가 바뀌지 않는다.
 */
export const BASE_SCENARIO_SCHEMA_VERSION = 3

/**
 * 외부 참조 선택(공개·계약 가격 버전, 평가일, 환율, 성능 선택)을 기록한 시나리오의 버전이다(2C 단계 3). 형식 4의 하드웨어
 * 대안도 같은 필드와 계산 의미로 보존한다. 참조 선택이 없는 입력은 계속 형식 3·4로 저장하므로 계산 키가 바뀌지 않는다.
 */
export const REFERENCE_SCENARIO_SCHEMA_VERSION = 5

/** 구체 API 대안·채택 규칙·고정 모델 성능 근거를 사용하는 입력의 버전이다. */
export const DECISION_SCENARIO_SCHEMA_VERSION = 6

export type ScenarioSchemaVersion =
  | typeof BASE_SCENARIO_SCHEMA_VERSION
  | typeof SCENARIO_SCHEMA_VERSION
  | typeof REFERENCE_SCENARIO_SCHEMA_VERSION
  | typeof DECISION_SCENARIO_SCHEMA_VERSION

/** 계산 대안 ID와 발행 가격의 원래 소유자를 구분한다. */
export interface ApiOptionInput {
  readonly id: string
  readonly modelId: string
  readonly sourceOptionId: string
}

/** 채택한 성능 근거다. 범위·출처·권한은 고정 발행 자료에서 확인한다. */
export interface ModelPerformanceSelectionInput {
  readonly modelId: string
  readonly modelRevisionId: string
  readonly snapshotId: string
  readonly snapshotHash: string
  readonly metricIds: readonly ModelPerformanceMetricId[]
}

export const MAX_API_OPTIONS = 50
export const MAX_MODEL_PERFORMANCE_SELECTIONS = 200

/**
 * 가격 버전 선택 정책이다. public_only는 공개 가격만, contract_required는 계약 가격만, contract_then_public은 계약에
 * 없는 가격을 같은 기반 공개 버전에서 읽는다. 계약 정책은 발행한 계약 버전의 정책과 같아야 한다.
 */
export const REFERENCE_CONTRACT_POLICIES = Object.freeze([
  'public_only',
  'contract_required',
  'contract_then_public',
] as const)
export type ReferenceContractPolicy = (typeof REFERENCE_CONTRACT_POLICIES)[number]

/** 대안·업무에 고정한 발행 성능 곡선과 가동률이다. 가동률은 0보다 크고 1 이하의 10진 문자열이다. */
export interface ThroughputSelectionInput {
  readonly optionId: string
  readonly workloadId: string
  readonly revisionId: string
  readonly utilization: string
}

/**
 * API 대안에 고정한 공급업체 가격이다(2D 7-5). 대안의 발행 가격 선택에 있는 개정 1개를 가리키며, 계산은 그 개정의
 * 공급업체·판매 경로·리전·시장 차원으로 입력·출력 단가를 해석한다. 선택이 없는 대안은 발행한 기본 조회 조건을 사용한다.
 */
export interface VendorPriceSelectionInput {
  readonly optionId: string
  readonly priceRevisionId: string
}

/** 공급업체 가격 선택의 최대 개수다. 대안 1개에 1개만 선택한다. */
export const MAX_VENDOR_PRICE_SELECTIONS = 50

/** 선택할 수 있는 환율 개정의 제공자다. ECB는 공개 수집 자료이고, organization은 조직의 수동 기준이다(2C 6-3). */
export const FX_SELECTION_PROVIDERS = Object.freeze(['ECB', 'organization'] as const)
export type FxSelectionProvider = (typeof FX_SELECTION_PROVIDERS)[number]

/**
 * 선택한 환율 개정의 값이다(2C 6-2). 기준정보 통화 1단위당 표시 통화 금액(rate), 제공자의 기준일(asOf), 제공자를 입력에
 * 고정하므로, 브라우저와 서버가 같은 값으로 계산하고, 새 환율 개정이 저장한 견적의 금액을 바꾸지 않는다. 서버는 저장할 때
 * 개정의 값과 같은지 확인한다.
 */
export interface FxSelectionInput {
  readonly rate: string
  readonly asOf: string
  readonly provider: FxSelectionProvider
}

/**
 * 형식 5의 외부 참조 선택이다. 서버는 저장할 때 '현재 가격'을 구체 ID로 한 번 해석하고, 입력에는 구체 선택만 저장한다.
 * 공개 전용이면 releaseId는 publicReleaseId이고, 계약 선택이면 releaseId는 contractReleaseId다.
 */
export interface ReferenceSelectionInput {
  readonly publicReleaseId: string
  readonly contractReleaseId: string | null
  readonly contractPolicy: ReferenceContractPolicy
  /** 가격 평가일(YYYY-MM-DD)이다. */
  readonly valuationDate: string
  /** 표시 통화 환산에 사용할 환율 개정 ID다. null이면 기준정보 환율 또는 사용자 입력 환율을 사용한다. */
  readonly exchangeRateRevisionId: string | null
  /** 선택한 환율 개정의 값이다. exchangeRateRevisionId가 있을 때만 입력한다. */
  readonly exchangeRate?: FxSelectionInput
  readonly throughputSelections: readonly ThroughputSelectionInput[]
  /** 대안별 공급업체 가격 선택이다. 생략하거나 비우면 모든 대안이 발행한 기본 가격을 사용한다. */
  readonly vendorPriceSelections?: readonly VendorPriceSelectionInput[]
  readonly modelPerformanceSelections?: readonly ModelPerformanceSelectionInput[]
}

/** 하드웨어 대안의 호스팅 방식이다. 하드웨어 대안은 GPU 시간 단위의 임대이므로, 자체 구축(on_premise)은 없다. */
export const HARDWARE_OPTION_HOSTINGS = Object.freeze(['hyperscaler', 'neocloud'] as const)
export type HardwareOptionHosting = (typeof HARDWARE_OPTION_HOSTINGS)[number]

/** 시나리오에 추가할 수 있는 하드웨어 대안의 최대 개수다. */
export const MAX_HARDWARE_OPTIONS = 20

/** 벤치마크 곡선 ID의 최대 길이다. 곡선 ID는 곡선 조건의 JSON 배열 문자열이다. */
export const MAX_CURVE_ID_LENGTH = 200

/** 예산 입력 방식이다. total은 전체 기간의 누적 예산, periods는 기간별 예산이다. */
export const BUDGET_MODES = ['total', 'periods'] as const
export type BudgetMode = (typeof BUDGET_MODES)[number]

/** 10진 문자열 입력의 최대 길이다. 저장소와 공유 링크도 같은 길이까지만 받는다. */
export { MAX_DECIMAL_TEXT_LENGTH } from '@/domain/value-objects/decimal'

/** 10진 문자열 입력의 소수 자릿수 상한이다. 계산 엔진의 10진수 자릿수와 같다. */
export { DECIMAL_SCALE as MAX_DECIMAL_FRACTION_DIGITS } from '@/domain/value-objects/decimal'

/** 처리량 곡선의 최대 측정점 수다. 저장소와 공유 링크도 같은 개수까지만 받는다. */
export const MAX_THROUGHPUT_CURVE_POINTS = 64

export interface ScenarioPeriodInput {
  readonly periodId: string
  /** 10진 문자열이다. */
  readonly employees: string
}

export interface ScenarioWorkloadInput {
  readonly workloadId: string
  /** 요구 품질 등급이다. null이면 품질 조건을 설정하지 않은 상태이며, 결론을 표시하지 않는다. */
  readonly requiredTier: QualityTier | null
  readonly dataRequirement: DataRequirement
  /**
   * 기간 ID별 참여율이다. 0 이상 1 이하의 10진 문자열이다. 사용자 수를 직원 수 × 참여율로 계산하는 업무에만
   * 입력한다.
   */
  readonly participationRates?: Readonly<Record<string, string>>
  /** 기간 ID별 사용자 수다. 0 이상의 10진 문자열이다. 업무별 사용자 수를 정한 업무에만 입력한다. */
  readonly users?: Readonly<Record<string, string>>
  /** 수요 가정을 바꾼 값이다. 지정하지 않은 항목은 기준정보 값을 사용한다. */
  readonly demand?: WorkloadDemandInput
  /** 응답 속도 목표다. 없으면 응답 속도 조건을 확인하지 않는다. */
  readonly responseTarget?: ResponseTargetInput
}

/** 응답 1건의 출력 토큰 수와 완료 시간(초)이다. 값은 10진 문자열이며, 빈 문자열은 입력하지 않은 값이다. */
export interface ResponseTargetInput {
  readonly outputTokens: string
  readonly completionSeconds: string
}

/** 업무 수요 가정을 바꾸는 값이다. 값은 10진 문자열이다. */
export type WorkloadDemandInput = Readonly<Partial<Record<DemandProfileField, string>>>

/**
 * 기준정보의 GPU 처리량 가정을 바꾸는 값이다. 측정값이면 출처와 측정일을 기록한다.
 * tokensPerGpuPerMonth는 응답 속도 목표가 없는 업무에 적용하고, 곡선은 응답 속도 목표가 있는 업무에 적용한다.
 */
export interface ThroughputInput {
  readonly tokensPerGpuPerMonth: string
  readonly source: ThroughputSource
  readonly sourceRef?: string
  readonly measuredAt?: string
  /** 응답 속도별 GPU당 월 처리량이다. 순서는 계산에 영향을 주지 않는다. */
  readonly curve?: readonly ThroughputCurvePointInput[]
}

/** 처리량 곡선의 측정점이다. 응답 속도는 사용자당 초당 토큰이고, 처리량은 가동률을 반영한 GPU당 월 토큰이다. */
export interface ThroughputCurvePointInput {
  readonly interactivity: string
  readonly tokensPerGpuPerMonth: string
}

/**
 * 비용 전망과 비교할 예산이다. 금액은 10진 문자열이며 통화는 기준정보 릴리스의 통화와 같아야 한다.
 * 기간별 예산은 기준정보의 모든 기간을 입력한다.
 */
export type BudgetInput =
  | { readonly mode: 'total'; readonly currency: string; readonly total: string }
  | {
      readonly mode: 'periods'
      readonly currency: string
      readonly periods: Readonly<Record<string, string>>
    }

/** 사용자가 고른 업무에 적용하는 실험의 공통 설정이다. */
export interface WorkloadExperimentSettingsInput {
  readonly enabled: boolean
  /** 실험을 적용할 업무 ID다. */
  readonly workloadIds: readonly string[]
}

export interface ModelRoutingSettingsInput extends WorkloadExperimentSettingsInput {
  /** 현재 선택한 대안으로 처리하는 요청 비중이다. 0 이상 1 미만이다. */
  readonly topShare: string
  /** 나머지 요청을 처리하는 대안 ID다. API 대안이나 GPU 대안이어야 한다. 빈 문자열은 고르지 않은 값이다. */
  readonly routedOptionId: string
}

export interface ContextReductionSettingsInput extends WorkloadExperimentSettingsInput {
  /** 요청당 입력 토큰 감소율이다. 0보다 크고 1보다 작다. */
  readonly reduction: string
}

export interface PromptCachingSettingsInput extends WorkloadExperimentSettingsInput {
  /** 입력 토큰 중 캐시에서 읽는 비중이다. */
  readonly readShare: string
  /** 입력 토큰 중 캐시에 쓰는 비중이다. 읽기 비중과 합이 1 이하여야 한다. */
  readonly writeShare: string
}

export interface BatchProcessingSettingsInput extends WorkloadExperimentSettingsInput {
  /** 배치로 처리하는 요청 비중이다. 0보다 크고 1 이하다. */
  readonly share: string
}

export interface CommitmentSettingsInput {
  readonly enabled: boolean
  /** 새 단가 조건이다. 시나리오의 단가 조건과 달라야 한다. 빈 문자열은 고르지 않은 값이다. */
  readonly pricingCondition: RentalPricingCondition | ''
}

/** GPU 운영 조건이다. 가동률과 여유율 중 입력한 값만 바꾼다. */
export interface GpuOperationsSettingsInput {
  readonly enabled: boolean
  /** 목표 가동률이다. 0보다 크고 1 이하다. */
  readonly utilization: string
  /** 여유율이다. 1 이상이다. */
  readonly headroomFactor: string
}

/**
 * 최적화 실험 설정이다. 켠 실험만 계산하고, 요약, 조합, 전환 지점, CSV의 계산에는 사용하지 않는다. 비중과 비율은
 * 0 이상 1 이하의 10진 문자열이며, 빈 문자열은 입력하지 않은 값이다. 실험 값의 기본값은 만들지 않는다.
 */
export interface ExperimentSettingsInput {
  readonly modelRouting?: ModelRoutingSettingsInput
  readonly contextReduction?: ContextReductionSettingsInput
  readonly promptCaching?: PromptCachingSettingsInput
  readonly batchProcessing?: BatchProcessingSettingsInput
  readonly commitment?: CommitmentSettingsInput
  readonly gpuOperations?: GpuOperationsSettingsInput
}

export interface ImprovementProposal {
  readonly mode: 'adopt' | 'remove'
  readonly rules: ExperimentSettingsInput
}
export interface ImprovementPreview {
  readonly rules: ExperimentSettingsInput
  readonly inputHash: string
  readonly previewHash: string
}
export interface AdoptImprovementsRequest extends ImprovementProposal {
  readonly inputHash: string
  readonly previewHash: string
}

/** 실험 종류별 설정 항목의 이름이다. 오류 경로는 'experiments.<항목 이름>.<필드>' 형식이다. */
export const EXPERIMENT_SETTING_KEYS = Object.freeze({
  model_routing: 'modelRouting',
  context_reduction: 'contextReduction',
  prompt_caching: 'promptCaching',
  batch_processing: 'batchProcessing',
  commitment: 'commitment',
  gpu_operations: 'gpuOperations',
} as const satisfies Record<ExperimentKind, keyof ExperimentSettingsInput>)

/**
 * 실험 입력 칸의 예시 값이다. 비중과 가동률은 비율(0~1)로, 여유율은 배수로 기록한다. 입력 칸의 안내 문구와 '예시 값으로
 * 계산'이 같은 값을 사용한다. 하위 대안은 시나리오마다 달라지므로 예시 값을 두지 않고, 약정 조건은 현재 단가 조건에 따라
 * 고를 수 있는 값이 달라지므로 예시 값을 두지 않는다.
 */
export const EXPERIMENT_EXAMPLE_VALUES: Readonly<
  Partial<Record<ExperimentKind, Readonly<Record<string, string>>>>
> = Object.freeze({
  model_routing: { topShare: '0.3' },
  context_reduction: { reduction: '0.2' },
  prompt_caching: { readShare: '0.5', writeShare: '0.1' },
  batch_processing: { share: '0.5' },
  gpu_operations: { utilization: '0.85', headroomFactor: '1.1' },
})

/**
 * 하드웨어 대안의 가격이다. 시간당 가격은 기준정보 통화의 GPU 1개 가격이며, 대안을 추가할 때의 가격을 고정한다.
 * 가격 목록의 가격이 바뀌어도, 저장한 시나리오의 계산은 바뀌지 않는다.
 */
export interface HardwarePriceInput {
  readonly hourlyPerGpu: string
  readonly source: GpuPriceSource
  /** 가격의 단가 조건이다. 가격 목록 항목의 조건이고, 조건이 없는 가격은 대안을 추가할 때 시나리오의 조건이다. */
  readonly pricingCondition: RentalPricingCondition
  /** 가격 목록 항목 ID다. 조직 견적은 없다. */
  readonly entryId?: string
  /** 가격의 출처 주소나 위치다. */
  readonly sourceRef?: string
  /** 가격의 조회일(YYYY-MM-DD) 또는 기준 월(YYYY-MM)이다. */
  readonly asOf?: string
}

/** 하드웨어 대안을 업무 1개에 적용하는 곡선과 운영점이다. */
export interface HardwareWorkloadCurveInput {
  /** 스냅숏의 곡선 ID다. 업무 길이에 가장 가까운 측정 시나리오의 곡선이다. */
  readonly curveId: string
  /** 운영점(사용자당 초당 토큰)이다. 업무에 응답 속도 목표가 있으면, 목표를 사용한다. */
  readonly operatingPoint: string
}

/**
 * GPU 하드웨어 비교 화면에서 추가한 GPU 임대 대안이다(형식 4). 측정 곡선은 스냅숏 ID와 내용 해시로 고정하고, 계산할
 * 때 같은 스냅숏에서 곡선을 읽는다.
 */
export interface HardwareOptionInput {
  /** 대안 ID다. 기준정보 대안 ID와 다른 하드웨어 대안 ID와 겹치지 않는다. */
  readonly optionId: string
  /** 하드웨어 기본 키다. 예를 들어 b200이다. */
  readonly hardwareId: string
  readonly hosting: HardwareOptionHosting
  /** InferenceX 모델 키다. 품질 등급은 자체 운영 후보 목록의 등급을 사용한다. */
  readonly modelKey: string
  readonly precision: string
  readonly snapshotId: string
  /** 스냅숏 내용 해시다. 계산할 때 읽은 스냅숏의 해시와 같아야 한다. */
  readonly snapshotHash: string
  /** 한 번에 임대하는 GPU 수다. */
  readonly gpusPerUnit: string
  readonly price: HardwarePriceInput
  /** 업무 ID별 곡선과 운영점이다. 곡선이 없는 업무는 처리량을 산정하지 않는다. */
  readonly workloads: Readonly<Record<string, HardwareWorkloadCurveInput>>
}

/**
 * 사용자가 편집하는 시나리오 입력이다. JSON으로 저장하고 공유하므로 수치는 10진 문자열로 보관한다.
 * 기준정보 릴리스의 기본값으로 모든 항목을 채운 뒤 사용자가 바꾼다.
 */
export interface ScenarioInput {
  /** 새 의사결정 필드를 사용하면 6, 참조 선택이 있으면 5, 하드웨어 대안이 있으면 4, 나머지는 3이다. */
  readonly schemaVersion: ScenarioSchemaVersion
  readonly releaseId: string
  /** 업무 묶음(견적 방식) ID다. 기간과 업무는 이 묶음의 값을 사용한다. */
  readonly workloadSetId: string
  /**
   * 모든 GPU 임대 대안에 같게 적용하는 단가 조건이다. 좌석형 구독의 결제 방식도 정한다. 1년 예약과 3년 약정이면
   * 연 결제, 온디맨드와 1개월 예약이면 월 결제다.
   */
  readonly pricingCondition: RentalPricingCondition
  readonly periods: readonly ScenarioPeriodInput[]
  readonly workloads: readonly ScenarioWorkloadInput[]
  /** 업무 ID별로 선택한 배포 방식 ID다. */
  readonly selection: Readonly<Record<string, string>>
  /** 비교 기준으로 삼는 조합이다. */
  readonly baselineSelection: Readonly<Record<string, string>>
  readonly throughput?: ThroughputInput
  /** 예산이다. 없으면 예산 대비 차이를 계산하지 않는다. */
  readonly budget?: BudgetInput
  /**
   * 결과 금액의 표시 통화다. 기준정보 통화이거나 기준정보에 환율을 기록한 통화여야 한다. 없으면 기준정보 통화로
   * 표시한다. 금액은 기준정보 통화로 계산하고, 결과를 만들 때 표시 통화로 환산한다.
   */
  readonly displayCurrency?: string
  /** 사용자가 입력한 환율(기준정보 통화 1단위당 표시 통화 금액)이다. 없으면 기준정보 환율을 적용한다. */
  readonly exchangeRate?: string
  /** 최적화 실험 설정이다. 없으면 실험을 모두 끈 상태다. */
  readonly experiments?: ExperimentSettingsInput
  /** GPU 하드웨어 비교에서 추가한 대안이다. 형식 4~6에 있다. */
  readonly hardwareOptions?: readonly HardwareOptionInput[]
  /** 외부 참조 선택이다. 형식 5·6에 있다. */
  readonly references?: ReferenceSelectionInput
  readonly apiOptions?: readonly ApiOptionInput[]
  /** 원본 입력에 적용할 최종 활성 규칙이다. 미리보기 experiments와 구분한다. */
  readonly adoptedImprovements?: ExperimentSettingsInput
}

/** 새 필드를 비워 두면 구형 입력의 의미와 해시를 유지한다. 편집·초안 전환·정규화가 함께 사용한다. */
export function scenarioSchemaVersionOf(
  input: Pick<
    ScenarioInput,
    'apiOptions' | 'adoptedImprovements' | 'references' | 'hardwareOptions'
  >,
): ScenarioSchemaVersion {
  if (
    (input.apiOptions?.length ?? 0) > 0 ||
    Object.values(input.adoptedImprovements ?? {}).some((rule) => rule?.enabled === true) ||
    (input.references?.modelPerformanceSelections?.length ?? 0) > 0
  )
    return DECISION_SCENARIO_SCHEMA_VERSION
  return input.references !== undefined
    ? REFERENCE_SCENARIO_SCHEMA_VERSION
    : (input.hardwareOptions?.length ?? 0) > 0
      ? SCENARIO_SCHEMA_VERSION
      : BASE_SCENARIO_SCHEMA_VERSION
}

/** 선택·기준 조합 없이 후보 비교에 사용하는 업무 수요다. */
export type ScenarioDemandInput = Pick<
  ScenarioInput,
  'releaseId' | 'workloadSetId' | 'periods' | 'workloads'
>
