import type { MoneyDto } from '@/application/dtos/common'
import type { CatalogModelDto, ModelWeights } from '@/application/dtos/model-catalog'
import type { FieldIssue } from '@/application/errors'
import type { QualityTier } from '@/application/dtos/scenario-input'
import type { ObservedModelPriceDto } from './model-catalog'
import type {
  ModelPerformanceExclusionReason,
  ModelPerformanceMetric,
  ModelPerformanceMetricId,
  ModelPerformanceSource,
} from '@/application/reference-data/model-performance-snapshot'
import type {
  ModelPerformanceSnapshotV3,
  ModelPerformanceMeasurementV3,
} from '@/application/reference-data/model-performance-v3'

export interface ModelPerformanceMeasurementV3Dto extends Omit<
  ModelPerformanceMeasurementV3,
  'value' | 'low' | 'high' | 'confidence' | 'conditions'
> {
  readonly value: string | null
  readonly low: string | null
  readonly high: string | null
  readonly confidence: {
    readonly level: string | null
    readonly method: string | null
    readonly sourceRef: string | null
  } | null
  readonly conditions: Omit<ModelPerformanceMeasurementV3['conditions'], 'successThreshold'> & {
    readonly successThreshold: string | null
  }
}
export interface ModelPerformanceV3ViewDto {
  readonly schemaVersion: 3
  readonly source: Omit<ModelPerformanceSnapshotV3['source'], 'reliabilityLimit'> & {
    readonly snapshotId: string
    readonly snapshotHash: string
    readonly reliabilityLimit?: {
      readonly value: string
      readonly unit: string
      readonly reason: string
    } | null
  }
  readonly metrics: ModelPerformanceSnapshotV3['metrics']
  readonly models: readonly (Omit<ModelPerformanceSnapshotV3['models'][number], 'measurements'> & {
    readonly key: string
    readonly measurements: readonly ModelPerformanceMeasurementV3Dto[]
  })[]
  readonly excluded: ModelPerformanceSnapshotV3['excluded']
}

export type { ModelPerformanceMetricId }

/** 모델 성능 비교 화면의 조작 값이다. 없으면, 첫 업무와 ECI를 사용하고, 모든 모델을 비교한다. */
export interface ModelPerformanceSettings {
  readonly explorationReleaseId?: string
  readonly snapshotId?: string
  readonly workloadId?: string
  readonly metric?: ModelPerformanceMetricId
  /** 가중치 공개 조건이다. 지정하면 조건을 만족하는 모델만 비교한다. */
  readonly weights?: ModelWeights
}

/** 비교 기준 업무의 요청 1건 형태다. 값은 10진 문자열이다. */
export interface ModelPerformanceWorkloadDto {
  readonly id: string
  readonly name: string
  readonly requiredTier: QualityTier | null
  readonly inputTokens: string
  readonly outputTokens: string
  readonly multiplier: string
}

/** 지표 값이다. low와 high는 신뢰 구간이며, ECI에만 있다. */
export interface ModelPerformanceScoreDto {
  readonly value: string
  readonly low?: string
  readonly high?: string
}

/** 모델의 대표 토큰 단가와 원본 위치다. */
export interface ModelPerformancePriceDto {
  readonly inputPerMillion: MoneyDto
  readonly outputPerMillion: MoneyDto
  readonly sourceRef?: string
}

/** 모델을 업무에 적용할 수 있는 API 대안이다. */
export interface ApplicableOptionDto {
  readonly optionId: string
  readonly name: string
  readonly modelId?: string
  readonly priceRevisionId?: string
  readonly price?: ModelPerformancePriceDto
}

export interface ModelPerformancePointDto {
  readonly benchmarkModelKey?: string
  readonly modelId: string
  readonly modelRevisionId?: string
  readonly name: string
  readonly company: string
  readonly weights: ModelWeights | null
  readonly qualityTier: QualityTier | null
  /** 성능 출처의 모델 이름이다. */
  readonly sourceModel: string
  readonly score: ModelPerformanceScoreDto
  readonly price: ModelPerformancePriceDto
  /** 업무 기준 혼합 단가(100만 토큰당)다. 업무의 요청당 토큰이 0이면 없다. */
  readonly blendedPricePerMillion?: MoneyDto
  readonly requestCost: MoneyDto
  /** 대상 업무의 수요만으로 산정한 참고 비용이다. 전체 견적·기준 대비 절감액이 아니다. */
  readonly periodCosts?: readonly {
    readonly periodId: string
    readonly monthlyCost: MoneyDto
    readonly periodCost: MoneyDto
  }[]
  /** 지수 ÷ 혼합 단가다. 혼합 단가가 0이거나 없으면 없다. */
  readonly qualityPerCost?: string
  readonly onFrontier: boolean
  /** 모델 등급이 업무의 요구 등급 이상이면 true다. */
  readonly meetsRequiredTier: boolean
  /** 업무의 요구 등급 이상 모델만으로 계산한 파레토 선에 있으면 true다. */
  readonly onEligibleFrontier: boolean
  /** 업무에 선택한 대안이 이 모델을 사용하면 true다. */
  readonly selected: boolean
  /** 업무 조건을 충족하는 API 대안 중 이 모델을 사용하는 대안이다. 없으면, 조합에 적용할 수 없다. */
  readonly applicableOptions: readonly ApplicableOptionDto[]
  /** 공개 가중치 모델이면서 공개 벤치마크 측정이 있을 때만 있는 자체 운영 지표다. */
  readonly selfHost?: SelfHostPerformanceDto
}

/**
 * 자체 운영 지표다. 하드웨어 비교의 운영점에서 월 비용이 가장 낮은 측정 하드웨어의 월 비용을 업무의 월 토큰으로 나눠
 * 100만 토큰당 비용으로 바꾼다.
 */
export interface SelfHostPerformanceDto {
  readonly hardwareName: string
  /** 운영점 응답 속도(사용자당 초당 토큰)다. */
  readonly operatingPoint: string
  readonly costPerMillion: MoneyDto
  /** 지수 ÷ 자체 운영 100만 토큰당 비용이다. 비용이 0이면 없다. */
  readonly qualityPerCost?: string
  /** 측정 자료의 스냅숏 ID다. */
  readonly snapshotId: string
}

/**
 * 비교하지 못한 모델과 사유다. not_mapped와 source_missing은 성능 자료가 없는 모델이고, metric_missing은 선택한
 * 지표가 없는 모델, price_missing은 대표 단가가 없는 모델이다.
 */
export interface ModelPerformanceMissingDto {
  readonly modelId: string
  readonly name: string
  readonly reason: ModelPerformanceExclusionReason | 'metric_missing' | 'price_missing'
  readonly note?: string
}

/** 전체 후보 행이다. 성능과 가격의 확인 여부를 독립 표시하며 없는 값을 비용 0으로 바꾸지 않는다. */
export interface ModelPerformanceCandidateDto extends Pick<
  CatalogModelDto,
  'id' | 'name' | 'company' | 'weights' | 'qualityTier' | 'aliases' | 'externalIds'
> {
  readonly observedPrices?: readonly ObservedModelPriceDto[]
  readonly benchmarkModelKey?: string
  readonly score?: ModelPerformanceScoreDto
  readonly modelRevisionId?: string
  readonly price?: ModelPerformancePriceDto
  readonly reasons: readonly ModelPerformanceMissingDto['reason'][]
  readonly applicableOptions?: readonly ApplicableOptionDto[]
}

export interface TierInversionModelDto {
  readonly modelId: string
  readonly name: string
  readonly qualityTier: QualityTier
}

/** 낮은 등급 모델의 지수가 높은 등급 모델보다 높은 쌍이다. 신뢰 구간이 있으면 구간이 겹치지 않는 쌍만 포함한다. */
export interface TierInversionDto {
  readonly lowerTier: TierInversionModelDto
  readonly higherTier: TierInversionModelDto
}

export interface ModelPerformanceViewDto {
  readonly costBasis?: 'workload_reference' | 'model_listing'
  readonly estimateReleaseId?: string
  readonly catalogSchemaVersion?: 2 | 3
  readonly totalModels?: number
  readonly candidates?: readonly ModelPerformanceCandidateDto[]
  readonly inputIssues?: readonly FieldIssue[]
  readonly currentSelection?: {
    readonly optionId: string
    readonly name: string
    readonly model: string
    readonly inCandidates: boolean
  }
  readonly source: ModelPerformanceSource & {
    readonly snapshotId: string
    readonly snapshotHash?: string
  }
  readonly price: {
    readonly releaseId: string
    readonly title: string
    readonly priceAsOf: string
    readonly currency: string
  }
  readonly workloads: readonly ModelPerformanceWorkloadDto[]
  readonly workloadId: string | null
  readonly metrics: readonly ModelPerformanceMetric[]
  readonly metric: ModelPerformanceMetricId
  readonly weights?: ModelWeights
  /** 업무에 선택한 대안이다. */
  readonly selectedOptionId?: string
  readonly selectedApiOptionId?: string
  /** 선택한 지표가 높은 순서다. 지표가 같으면 혼합 단가가 낮은 순서다. */
  readonly points: readonly ModelPerformancePointDto[]
  /** 모델 목록 순서다. */
  readonly missing: readonly ModelPerformanceMissingDto[]
  readonly tierInversions: readonly TierInversionDto[]
}
