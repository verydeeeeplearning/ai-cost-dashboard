import type { MoneyDto } from '@/application/dtos/common'
import type { PriceConditions } from '@/domain/platform/catalog/price-revision'
import type { QualityTier, RentalPricingCondition } from '@/application/dtos/scenario-input'
import type { SeatBillingDto, SourcedTextDto } from '@/application/dtos/scenario-overview'
import type {
  ModelMetricKind,
  CatalogModel,
  ModelWeights,
  PriceRecordPurpose,
  PriceRecordSource,
} from '@/application/reference-data/model-catalog'
import type { PriceAgreement } from '@/domain/services/model-catalog'
import type { VendorPriceComparisonDto } from './vendor-prices'

export type { ModelMetricKind, ModelWeights, PriceAgreement, PriceRecordSource }

/**
 * 공급 채널이다. 모델을 조달하는 방식이며 대시보드 대안의 종류와 같다. api는 토큰 단가, gpu는 GPU 임대·구매,
 * seat는 좌석 구독이다.
 */
export type SupplyChannel = 'api' | 'gpu' | 'seat'

// 화면이 필터 선택지를 만들 때 사용하는 허용 값 목록이다.
export const SUPPLY_CHANNELS: readonly SupplyChannel[] = Object.freeze(['api', 'gpu', 'seat'])
export const MODEL_WEIGHTS: readonly ModelWeights[] = Object.freeze(['open', 'closed'])

/** 모델 목록 조회 조건이다. 지정한 조건을 모두 만족하는 모델만 반환한다. */
export interface ModelCatalogQuery {
  /** 모델 목록의 릴리스다. 지정하지 않으면 기본 릴리스를 사용한다. */
  readonly releaseId?: string
  readonly qualityTier?: QualityTier
  /** 그 채널의 단가 행이 있는 모델만 남긴다. */
  readonly channel?: SupplyChannel
  readonly weights?: ModelWeights
}

export interface CatalogReleaseDto {
  readonly releaseId: string
  readonly title: string
  readonly priceAsOf: string
  readonly verification: 'unverified' | 'verified'
  /** 목록의 모든 단가를 표시하는 기준정보 통화다. */
  readonly currency: string
}

/** 모델을 사용하는 대시보드 대안이다. channel은 대안의 종류다. */
export interface CatalogOptionRefDto {
  readonly id: string
  readonly name: string
  readonly channel: SupplyChannel
}

/** 토큰 단가 기록의 출처다. 워크북 시트 3개와 대시보드 대안이다. */
export type TokenPriceSource = PriceRecordSource | 'deployment_option'

/** 토큰 100만 개당 단가 기록 하나다. */
export interface TokenPriceDto {
  readonly source: TokenPriceSource
  readonly recordPurpose?: PriceRecordPurpose
  readonly priceRevisionId?: string | null
  readonly outputPriceRevisionId?: string | null
  readonly modelId?: string
  /** 원문의 모델 표기다. 대시보드 대안은 대안의 모델 표기 전체이며, 여러 모델을 함께 표기할 수 있다. */
  readonly recordedName: string
  readonly inputPerMillion: MoneyDto
  readonly outputPerMillion: MoneyDto
  readonly sourceRef?: string
  readonly note?: string
  /** 대시보드 대안의 단가이면 그 대안이다. */
  readonly option?: CatalogOptionRefDto
}

/** GPU 대안의 단가 하나다. 임대 대안은 단가 조건마다 행이 하나다. */
export interface GpuPriceDto {
  readonly option: CatalogOptionRefDto
  /** 대안의 모델 표기 전체다. */
  readonly recordedName: string
  readonly hosting: 'hyperscaler' | 'neocloud' | 'on_premise'
  readonly hardware: string
  /** 구성 단위 1개의 GPU 수다. */
  readonly gpusPerUnit: string
  readonly acquisition: 'rental' | 'purchase'
  /** 임대 대안의 과금 단위와 단가 조건이다. 구매 대안은 없다. */
  readonly billingUnit?: 'gpu_hour' | 'gpu_month'
  readonly pricingCondition?: RentalPricingCondition
  readonly commitmentMonths?: string
  readonly upfrontPerUnit?: MoneyDto
  readonly billedHoursPerMonth?: string
  /** 단가의 기준이다. gpu는 GPU 1개, unit은 구성 단위 1개(GPU gpusPerUnit개)다. */
  readonly per: 'gpu' | 'unit'
  readonly price: MoneyDto
  readonly sourceRef?: string
  readonly note?: string
}

/** 좌석형 대안의 결제 방식 하나의 좌석당 월 단가다. */
export interface SeatPriceDto {
  readonly option: CatalogOptionRefDto
  /** 대안의 모델 표기 전체다. */
  readonly recordedName: string
  readonly billing: SeatBillingDto
  readonly pricePerSeatPerMonth: MoneyDto
  /** 최소 좌석 수다. 없으면 최소 좌석 수를 적용하지 않는다. */
  readonly minimumSeats?: SourcedTextDto<string>
  readonly sourceRef?: string
  readonly note?: string
}

/** 공통 지표 하나다. value는 원문 표기다. 워크북에 측정일이 없으면 measuredAt이 없다. */
export interface ModelMetricDto {
  readonly kind: ModelMetricKind
  /** 벤치마크의 측정 항목 이름이다. */
  readonly label?: string
  readonly value: string
  readonly recordedName: string
  readonly sourceRef: string
  readonly measuredAt?: string
}

/** 모델 조사표의 기록 하나다. 모든 값은 원문 표기다. */
export interface ModelProfileDto {
  readonly recordedName: string
  readonly sourceRef: string
  readonly description?: string
  readonly enterpriseVersion?: string
  readonly agentic?: string
  readonly multimodal?: string
  readonly strengths?: string
  readonly primaryUseCase?: string
  readonly adoption?: string
  readonly pricingModel?: string
  readonly limitations?: string
}

/** 모델에 연결한 다른 이름이다. */
export interface CatalogAliasDto {
  readonly name: string
  readonly sourceRef?: string
  readonly note?: string
}

export interface CatalogModelDto extends Pick<
  CatalogModel,
  'releasedAt' | 'firstObservedAt' | 'lastVerifiedAt'
> {
  readonly observedPrices?: readonly ObservedModelPriceDto[]
  readonly id: string
  readonly name: string
  readonly company: string
  readonly weights: ModelWeights | null
  readonly qualityTier: QualityTier | null
  /** 원문 표기의 적합한 용도다. */
  readonly useCase?: string
  /** 원문 표기의 주요 기능이다. */
  readonly capabilities?: string
  readonly sourceRef: string
  readonly aliases: readonly CatalogAliasDto[]
  readonly externalIds?: readonly string[]
  /** 단가 행이 있는 공급 채널이다. api, gpu, seat 순서다. */
  readonly channels: readonly SupplyChannel[]
  /** 대표 단가다. 형식 1은 모델 단가표, 형식 2는 실제 계산 가격 개정에서 읽는다. */
  readonly listPrice?: TokenPriceDto
  /** 계산 단가가 여러 조건으로 나뉘어 있으면 대표 단가 대신 조건 선택을 안내한다. */
  readonly priceSelectionRequired?: boolean
  /**
   * 형식 1은 워크북 토큰 단가의 일치 여부다. 형식 2는 같은 실제 계산 개정의 기록만 비교하고,
   * 정보용 과거·묶음 평균은 제외한다.
   */
  readonly priceAgreement: PriceAgreement
  /** 워크북 토큰 단가 기록(모델 단가표, 비용 분석표, 모델 조사표 순서)과 API 대안의 단가다. */
  readonly tokenPrices: readonly TokenPriceDto[]
  readonly gpuPrices: readonly GpuPriceDto[]
  readonly seatPrices: readonly SeatPriceDto[]
  /** 모델 표기에 이 모델이 있는 대시보드 대안이다. 단가가 없는 대안도 포함한다. */
  readonly options: readonly CatalogOptionRefDto[]
  readonly metrics: readonly ModelMetricDto[]
  readonly profiles: readonly ModelProfileDto[]
  /** 자체 운영 후보가 해당 모델의 목록 ID를 지정했으면, 공개 벤치마크의 모델 키와 측정 하드웨어 수다. */
  readonly benchmark?: CatalogModelBenchmarkDto
  /** 발행 자료의 가격 개정에 비교할 공급업체 단가가 있으면, 공급업체별 가격 비교다(2D 6-3). */
  readonly vendorPrices?: VendorPriceComparisonDto
}

/** 수집한 단가의 표시 근거다. 적용일·분류 미확정 값을 계산 가격으로 승격하지 않는다. */
export interface ObservedModelPriceDto {
  readonly provider: string
  readonly channel: string
  readonly region: string | null
  readonly conditions: PriceConditions
  readonly inputPerMillion?: MoneyDto
  readonly outputPerMillion?: MoneyDto
  readonly priceRevisionIds: readonly string[]
  readonly sourceUrls: readonly string[]
  readonly observedAt: string | null
  readonly effectiveFrom: string | null
  readonly effectiveUntil: string | null
  readonly effectiveDateStatus: 'confirmed' | 'unknown'
}

export interface CatalogModelBenchmarkDto {
  readonly modelKey: string
  readonly modelName: string
  readonly hardwareCount: number
}

/** 공개 벤치마크 스냅숏의 출처다. */
export interface BenchmarkSourceDto {
  readonly snapshotId: string
  readonly name: string
  readonly retrievedAt: string
}

/** 자체 운영 후보 모델과 스냅숏의 측정 범위다. 하드웨어와 시나리오는 스냅숏의 순서다. */
export interface SelfHostCandidateDto {
  readonly benchmarkModelKey: string
  readonly name: string
  readonly company: string
  readonly qualityTier: QualityTier
  readonly qualityBasis: string
  /** 모델 목록에 같은 ID가 있을 때만 있다. */
  readonly catalogModelId?: string
  readonly hardwareIds: readonly string[]
  readonly scenarioIds: readonly string[]
  readonly precisions: readonly string[]
  /** 측정이 없으면, 없다. */
  readonly latestMeasuredAt?: string
}

/** 모델에 연결하지 않은 이름과 그 이름의 기록이다. */
export interface UnlinkedNameDto {
  readonly name: string
  /** 연결하지 않은 사유다. */
  readonly note?: string
  /** 이 이름으로 기록한 워크북 기록(단가, 조사 기록, 공통 지표)의 원본 위치다. */
  readonly sourceRefs: readonly string[]
  /** 이 이름으로 기록한 워크북 토큰 단가다. */
  readonly tokenPrices: readonly TokenPriceDto[]
  /** 모델 표기에 이 이름이 있는 대시보드 대안이다. */
  readonly options: readonly CatalogOptionRefDto[]
}

export interface ModelCatalogDto {
  readonly schemaVersion?: 2 | 3
  readonly release: CatalogReleaseDto
  readonly sourceNote: string
  /** 필터를 적용하기 전의 모델 수다. */
  readonly totalModels: number
  /** 조회 조건을 만족하는 모델이다. 모델 단가표 순서다. */
  readonly models: readonly CatalogModelDto[]
  /** 모델에 연결하지 않은 이름이다. 조회 조건과 관계없이 모두 반환하며, 워크북 기록에 처음 나온 순서다. */
  readonly unlinkedNames: readonly UnlinkedNameDto[]
  /** 벤치마크 저장소를 연결한 구성에서만 있다. */
  readonly benchmarkSource?: BenchmarkSourceDto
  readonly selfHostCandidates?: readonly SelfHostCandidateDto[]
}
