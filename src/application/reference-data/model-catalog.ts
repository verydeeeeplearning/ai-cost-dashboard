import type { Decimal } from '@/domain/value-objects/decimal'
import type { QualityTier } from '@/domain/value-objects/quality-tier'

/** 모델 가중치의 공개 여부다. open은 공개 가중치, closed는 비공개 모델이다. */
export type ModelWeights = 'open' | 'closed'

/**
 * 토큰 단가 기록의 출처 시트다. model_price_sheet는 모델 단가표(AI Source Model Cost Data Colle), cost_analysis는
 * 비용 분석표(Cost Analysis), research는 모델 조사표(AI Models Competitive Research)다.
 */
export type PriceRecordSource =
  'model_price_sheet' | 'cost_analysis' | 'research' | 'published_price'

export type PriceRecordPurpose = 'calculation' | 'historical' | 'bundle_average'

export type ModelMetricKind = 'context_window' | 'max_output' | 'speed' | 'benchmark'

/** 모델 단가표의 모델이다. 모델 목록의 기준이며, 다른 시트의 기록은 이름으로 연결한다. */
export interface CatalogModel {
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
}

export interface CatalogAlias {
  readonly name: string
  readonly modelId: string
  readonly sourceRef?: string
  readonly note?: string
}

/** 워크북의 토큰 단가 기록이다. modelName은 워크북 원문 표기이며, 모델 연결은 별칭 사전으로 한다. */
export interface CatalogPriceRecord {
  readonly modelName: string
  readonly source: PriceRecordSource
  readonly inputPerMillion: Decimal
  readonly outputPerMillion: Decimal
  readonly sourceRef: string
  readonly note?: string
  /** 형식 2는 실제 계산 단가와 정보용 과거·묶음 기록을 구분한다. */
  readonly recordPurpose?: PriceRecordPurpose
  /** 토큰 입력 항목의 개정이다. 정보용 워크북·묶음 평균은 null이다. */
  readonly priceRevisionId?: string | null
  readonly outputPriceRevisionId?: string | null
  readonly modelId?: string
  readonly optionId?: string
}

/** 모델 조사표의 기록이다. 모든 값은 원문 표기다. */
export interface CatalogProfile {
  readonly modelName: string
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

/** 공통 지표다. value는 원문 표기이고, 벤치마크는 label에 측정 항목 이름을 둔다. 측정일이 없으면 measuredAt이 없다. */
export interface CatalogMetric {
  readonly modelName: string
  readonly kind: ModelMetricKind
  readonly label?: string
  readonly value: string
  readonly sourceRef: string
  readonly measuredAt?: string
}

/** 모델에 연결하지 않은 이름의 설명이다. */
export interface CatalogNameNote {
  readonly name: string
  readonly note: string
}

/** 기준정보 릴리스 하나의 모델 목록이다. */
export interface ModelCatalog {
  /** 구형 형식 1은 이 필드를 추가하지 않고 기존 읽기 결과를 유지한다. */
  readonly schemaVersion?: 2 | 3
  readonly releaseId: string
  readonly sourceNote: string
  readonly models: readonly CatalogModel[]
  readonly aliases: readonly CatalogAlias[]
  readonly priceRecords: readonly CatalogPriceRecord[]
  readonly profiles: readonly CatalogProfile[]
  readonly metrics: readonly CatalogMetric[]
  readonly nameNotes: readonly CatalogNameNote[]
}
