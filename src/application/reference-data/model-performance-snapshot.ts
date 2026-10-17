import type { Decimal } from '@/domain/value-objects/decimal'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'

/**
 * 모델 성능 스냅숏이 제공하는 지표다. eci는 Epoch Capabilities Index(여러 벤치마크를 하나의 척도로 합친 지수)이고,
 * Epoch의 개별 벤치마크는 정답률(0~1)이다. gpqa_diamond는 대학원 수준 과학 추론, swe_bench_verified는 실제 저장소의
 * 코딩 과제, otis_mock_aime는 경시 수학 문제다. AA의 무료 지수는 별도 척도로 표시한다.
 */
export const EPOCH_MODEL_PERFORMANCE_METRIC_IDS = Object.freeze([
  'eci',
  'gpqa_diamond',
  'swe_bench_verified',
  'otis_mock_aime',
] as const)

/** AA 무료 지수다. ECI와 척도를 합치지 않고, 제공하지 않은 개별 평가 점수는 추가하지 않는다. */
export const ARTIFICIAL_ANALYSIS_METRICS = Object.freeze([
  { id: 'artificial_analysis_intelligence_index', name: 'AA Intelligence Index', kind: 'index' },
  { id: 'artificial_analysis_coding_index', name: 'AA Coding Index', kind: 'index' },
  { id: 'artificial_analysis_agentic_index', name: 'AA Agentic Index', kind: 'index' },
  {
    id: 'artificial_analysis_finance_and_accounting_index',
    name: 'AA Finance & Accounting Index',
    kind: 'index',
  },
  {
    id: 'artificial_analysis_strategy_and_ops_index',
    name: 'AA Strategy & Ops Index',
    kind: 'index',
  },
  { id: 'artificial_analysis_legal_index', name: 'AA Legal Index', kind: 'index' },
  {
    id: 'artificial_analysis_healthcare_and_medical_index',
    name: 'AA Healthcare & Medical Index',
    kind: 'index',
  },
  { id: 'artificial_analysis_engineering_index', name: 'AA Engineering Index', kind: 'index' },
  { id: 'artificial_analysis_economics_index', name: 'AA Economics Index', kind: 'index' },
] as const)
export const MODEL_PERFORMANCE_METRIC_IDS = Object.freeze([
  ...EPOCH_MODEL_PERFORMANCE_METRIC_IDS,
  ...ARTIFICIAL_ANALYSIS_METRICS.map((row) => row.id),
] as const)

export type ModelPerformanceMetricId = (typeof MODEL_PERFORMANCE_METRIC_IDS)[number]

/** index는 상한이 없는 지수이고, accuracy는 0 이상 1 이하의 정답률이다. */
export type ModelPerformanceMetricKind = 'index' | 'accuracy'

export interface ModelPerformanceMetric {
  readonly id: ModelPerformanceMetricId
  /** 출처의 지표 이름이다. 예를 들어 GPQA diamond다. */
  readonly name: string
  readonly kind: ModelPerformanceMetricKind
}

/** 성능 자료의 대상이다. 모델 목록의 모델이거나, 모델 목록에 없는 자체 운영 후보 모델이다. */
export type ModelPerformanceSubject =
  | { readonly kind: 'catalog'; readonly catalogModelId: string }
  | { readonly kind: 'self_host_candidate'; readonly benchmarkModelKey: string }

/** 지표 값이다. low와 high는 신뢰 구간이며, ECI에만 있다. */
export interface ModelPerformanceScore {
  readonly conditions?: Readonly<Record<string, string>>
  readonly metric: ModelPerformanceMetricId
  readonly value: Decimal
  readonly low?: Decimal
  readonly high?: Decimal
}

/** AA의 모델 가격 참조와 median이며 체결 단가·청구·SLO 측정이 아닙니다. */
export interface ModelPerformanceReferenceValues {
  readonly pricing: {
    readonly currency: 'USD'
    readonly unit: 'USD/1M tokens'
    readonly inputTokens: Decimal | null
    readonly outputTokens: Decimal | null
    readonly cacheReadTokens: Decimal | null
    readonly cacheWriteTokens: Decimal | null
  } | null
  readonly performance: {
    readonly statistic: 'median'
    readonly outputTokensPerSecond: Decimal | null
    readonly timeToFirstTokenSeconds: Decimal | null
    readonly timeToFirstAnswerTokenSeconds: Decimal | null
    readonly endToEndSeconds: Decimal | null
  } | null
}

export interface ModelPerformanceRecord {
  readonly subject: ModelPerformanceSubject
  /** 출처의 모델 이름이다. 예를 들어 Kimi K2.5다. */
  readonly sourceModel: string
  readonly organization: string
  /** 출처의 가중치 공개 구분이다. 예를 들어 Open weights, Closed weights다. */
  readonly accessibility: string
  readonly releaseDate: string | null
  readonly modelRevisionId?: string
  readonly modelAliasId?: string
  readonly scores: readonly ModelPerformanceScore[]
  readonly referenceValues?: ModelPerformanceReferenceValues
}

/** not_mapped는 대응표에서 대응하지 않은 모델이고, source_missing은 대응한 모델 이름이 출처 자료에 없는 경우다. */
export type ModelPerformanceExclusionReason = 'not_mapped' | 'source_missing'

export interface ModelPerformanceExclusion {
  readonly subject: ModelPerformanceSubject
  readonly reason: ModelPerformanceExclusionReason
  readonly note?: string
}

/** 성능 자료의 출처다. 화면은 citation과 license로 출처 표시 의무(CC BY 4.0)를 이행한다. */
export interface ModelPerformanceSource {
  /** 고정 번들 읽기 투영이며 원수집 rawHash와 별도입니다. */
  readonly referenceProjection?: {
    readonly hashBasis: 'normalized_document/1'
    readonly originalRequestHash: string
  }
  readonly current?: boolean
  readonly withdrawal?: { readonly reason: string; readonly withdrawnAt: string }
  readonly key?: string
  readonly sourceId?: string
  readonly scope?: ReferenceScope
  readonly parserVersion?: string
  readonly rawHash?: string
  readonly name: string
  readonly title: string
  readonly url: string
  readonly license: string
  readonly licenseUrl: string
  readonly citation: string
  /** 조회일(YYYY-MM-DD)이다. */
  readonly retrievedAt: string
}

export interface ModelPerformanceSnapshot {
  readonly schemaVersion?: 2
  readonly contentHash?: string
  readonly snapshotId: string
  readonly source: ModelPerformanceSource
  readonly metrics: readonly ModelPerformanceMetric[]
  readonly models: readonly ModelPerformanceRecord[]
  readonly excluded: readonly ModelPerformanceExclusion[]
}

/** 대상의 문자열 키다. 같은 대상의 중복을 찾을 때 사용한다. */
export function subjectKey(subject: ModelPerformanceSubject): string {
  return subject.kind === 'catalog'
    ? `catalog:${subject.catalogModelId}`
    : `self_host_candidate:${subject.benchmarkModelKey}`
}

/** 대상의 성능 자료다. 대응표에서 대응하지 않았거나 출처 자료에 없는 대상은 undefined다. */
export function performanceOf(
  snapshot: ModelPerformanceSnapshot,
  subject: ModelPerformanceSubject,
): ModelPerformanceRecord | undefined {
  const key = subjectKey(subject)
  return snapshot.models.find((model) => subjectKey(model.subject) === key)
}
