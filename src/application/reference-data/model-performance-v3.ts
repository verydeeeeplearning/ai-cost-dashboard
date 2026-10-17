import type { Decimal } from '@/domain/value-objects/decimal'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import type {
  ModelPerformanceSource,
  ModelPerformanceSubject,
  ModelPerformanceExclusion,
  ModelPerformanceSnapshot,
} from './model-performance-snapshot'

export type ModelPerformanceSubjectV3 =
  ModelPerformanceSubject | { readonly kind: 'source_model'; readonly sourceModelKey: string }

/** 원천 모델 식별자는 등록된 catalog/자체 운영 후보와 구분합니다. */
export function modelPerformanceSubjectV3Key(
  sourceId: string,
  subject: ModelPerformanceSubjectV3,
): string {
  const value =
    subject.kind === 'source_model'
      ? subject.sourceModelKey
      : subject.kind === 'catalog'
        ? subject.catalogModelId
        : subject.benchmarkModelKey
  return JSON.stringify([sourceId, subject.kind, value])
}

/** 형식3은 출처에서 선언한 지표를 읽습니다. 구형 계산/시나리오의 metric ID는 확장하지 않습니다. */
export interface ModelPerformanceMetricV3 {
  readonly id: string
  readonly name: string
  readonly kind: 'index' | 'accuracy' | 'score' | 'duration'
  readonly unit: string
  readonly family: 'model_quality' | 'inference_performance' | 'external_time_horizon'
  readonly basis: 'source_score' | 'inference_latency' | 'human_task_length'
}
export interface ModelPerformanceMeasurementV3 {
  readonly metric: string
  readonly value: Decimal | null
  readonly low: Decimal | null
  readonly high: Decimal | null
  readonly confidence: {
    readonly level: Decimal | null
    readonly method: string | null
    readonly sourceRef: string | null
  } | null
  readonly conditions: {
    readonly successThreshold: Decimal | null
    readonly suiteVersion: string | null
    readonly scaffolds: readonly (string | null)[]
    readonly inferenceConditions: Readonly<Record<string, string>>
  }
  readonly derivation: 'fitted_estimate' | 'extrapolated' | 'unknown'
  readonly evaluatedAt: string | null
}
export interface ModelPerformanceSnapshotV3 {
  readonly schemaVersion: 3
  readonly snapshotId: string
  readonly contentHash: string
  readonly source: ModelPerformanceSource & {
    readonly key: string
    readonly sourceId: string
    readonly scope: ReferenceScope
    readonly kind: 'synthetic_fixture' | 'public_reference'
    readonly referenceRights: 'unconfirmed' | 'public_reference'
    readonly lastActiveUpdate?: string | null
    readonly reliabilityLimit?: {
      readonly value: Decimal
      readonly unit: string
      readonly reason: string
    } | null
  }
  readonly metrics: readonly ModelPerformanceMetricV3[]
  readonly models: readonly {
    readonly subject: ModelPerformanceSubjectV3
    readonly sourceModel: string
    readonly organization: string | null
    readonly accessibility: string | null
    readonly releaseDate: string | null
    readonly measurements: readonly ModelPerformanceMeasurementV3[]
  }[]
  readonly excluded: readonly ModelPerformanceExclusion[]
}
export type VersionedModelPerformanceSnapshot =
  ModelPerformanceSnapshot | ModelPerformanceSnapshotV3
