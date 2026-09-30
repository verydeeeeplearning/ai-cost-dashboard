import type {
  BenchmarkGroupKey,
  BenchmarkPoint,
} from '@/domain/platform/benchmarks/benchmark-group'
import type { BenchmarkScenario } from '@/domain/platform/benchmarks/length-match'
import type { Decimal } from '@/domain/value-objects/decimal'
import type { GpuHardware } from '@/domain/value-objects/gpu-hardware'

/** 스냅숏을 만들 때 조회한 요청 1건이다. rows는 벤치마크 응답의 행 수다. */
export interface BenchmarkSourceRequest {
  readonly url: string
  readonly bytes: number
  readonly retrievedAt: string
  readonly rows?: number
}

/** 측정 자료의 출처다. 화면과 근거는 name과 retrievedAt을 출처 문구로 표시한다. */
export interface BenchmarkSnapshotSource {
  readonly name: string
  readonly apiBaseUrl: string
  readonly apiVersion: string
  /** 조회일(YYYY-MM-DD)이다. */
  readonly retrievedAt: string
  readonly requests: readonly BenchmarkSourceRequest[]
}

export interface BenchmarkModel {
  /** InferenceX 모델 키다. 예를 들어 qwen3.5다. */
  readonly key: string
  /** InferenceX 표시 이름이다. 예를 들어 Qwen-3.5-397B-A17B다. */
  readonly displayName: string
}

/**
 * 스냅숏의 하드웨어다. referenceCostPerHour는 SemiAnalysis의 GPU 시간당 비용 추정(owning은 자체 보유, rental은
 * 임대 기준)이며, 사용자가 참고 추정가를 선택할 때만 계산에 사용한다(H4).
 */
export interface BenchmarkHardware extends GpuHardware {
  readonly referenceCostPerHour?: { readonly owning: Decimal; readonly rental: Decimal }
}

/** 곡선 조건 1개의 처리량 곡선이다. 측정점은 비지배점이며, 응답 속도가 낮은 순서다. */
export interface SnapshotCurve {
  readonly id: string
  readonly key: BenchmarkGroupKey
  /** 측정에 사용한 서빙 이미지다. 이미지가 여러 개이면, 없다. */
  readonly image?: string
  /** 측정 실행 링크다. 측정점의 실행 링크가 다르면, 측정점마다 기록한다. */
  readonly runUrl?: string
  readonly points: readonly BenchmarkPoint[]
  /** 지배점이라 제외한 측정점 수다. */
  readonly dominatedCount: number
  /** 측정점 수 한도를 넘어 줄인 측정점 수다. */
  readonly reducedCount: number
  /** 발행한 성능 개정의 ID다. 발행 릴리스로 만든 스냅숏의 곡선에만 있다(2C 5-7). */
  readonly revisionId?: string
}

/** 제외한 측정 행 수다. reason은 제외 사유 코드다. */
export interface BenchmarkExclusion {
  readonly model: string
  readonly reason: string
  readonly count: number
}

/** 공개 벤치마크의 스냅숏이다. 같은 스냅숏 ID와 내용 해시는 같은 측정값을 뜻한다. */
export interface BenchmarkSnapshot {
  readonly snapshotId: string
  readonly contentHash: string
  readonly source: BenchmarkSnapshotSource
  readonly models: readonly BenchmarkModel[]
  readonly hardware: readonly BenchmarkHardware[]
  readonly scenarios: readonly BenchmarkScenario[]
  readonly curves: readonly SnapshotCurve[]
  readonly excluded: readonly BenchmarkExclusion[]
}

export interface CurveQuery {
  readonly model: string
  /** 시나리오 ID다. 예를 들어 8k/1k다. 스냅숏에 없는 시나리오이면, 결과가 없다. */
  readonly scenarioId?: string
  readonly precision?: string
  readonly hardwareId?: string
}

/** 조건에 맞는 곡선을 스냅숏의 순서대로 반환한다. 지정하지 않은 조건은 검사하지 않는다. */
export function findCurves(
  snapshot: BenchmarkSnapshot,
  query: CurveQuery,
): readonly SnapshotCurve[] {
  const scenario =
    query.scenarioId === undefined
      ? undefined
      : snapshot.scenarios.find(({ id }) => id === query.scenarioId)
  if (query.scenarioId !== undefined && scenario === undefined) {
    return []
  }
  return snapshot.curves.filter(
    ({ key }) =>
      key.model === query.model &&
      (scenario === undefined ||
        (key.benchmarkType === scenario.benchmarkType &&
          key.isl === scenario.isl &&
          key.osl === scenario.osl)) &&
      (query.precision === undefined || key.precision === query.precision) &&
      (query.hardwareId === undefined || key.hardwareId === query.hardwareId),
  )
}

/** 모델 1개의 측정 범위다. 하드웨어와 시나리오는 스냅숏의 순서이고, 정밀도는 사전 순서다. */
export interface ModelCoverage {
  readonly hardwareIds: readonly string[]
  readonly scenarioIds: readonly string[]
  readonly precisions: readonly string[]
  readonly latestMeasuredAt?: string
}

export function coverageOf(snapshot: BenchmarkSnapshot, model: string): ModelCoverage {
  const curves = snapshot.curves.filter(({ key }) => key.model === model)
  const latest = curves
    .map(({ key }) => key.date)
    .sort()
    .at(-1)
  return {
    hardwareIds: snapshot.hardware
      .map(({ id }) => id)
      .filter((id) => curves.some(({ key }) => key.hardwareId === id)),
    scenarioIds: snapshot.scenarios
      .filter((scenario) =>
        curves.some(
          ({ key }) =>
            key.benchmarkType === scenario.benchmarkType &&
            key.isl === scenario.isl &&
            key.osl === scenario.osl,
        ),
      )
      .map(({ id }) => id),
    precisions: [...new Set(curves.map(({ key }) => key.precision))].sort(),
    ...(latest === undefined ? {} : { latestMeasuredAt: latest }),
  }
}

/** 모델 1개의 측정 범위 요약이다. */
export interface BenchmarkModelSummary extends BenchmarkModel, ModelCoverage {}

/**
 * 모델 목록 화면이 사용하는 스냅숏 요약이다. 스냅숏 전체(약 270KB)는 하드웨어 비교 화면만 불러오고, 모델 목록 화면은
 * 모델별 측정 범위와 출처만 포함한 요약을 불러온다. contentHash는 요약을 만든 스냅숏의 내용 해시다.
 */
export interface BenchmarkSummary {
  readonly snapshotId: string
  readonly contentHash: string
  readonly source: Pick<BenchmarkSnapshotSource, 'name' | 'retrievedAt'>
  readonly models: readonly BenchmarkModelSummary[]
}

export function summarizeSnapshot(snapshot: BenchmarkSnapshot): BenchmarkSummary {
  return {
    snapshotId: snapshot.snapshotId,
    contentHash: snapshot.contentHash,
    source: { name: snapshot.source.name, retrievedAt: snapshot.source.retrievedAt },
    models: snapshot.models.map((model) => ({
      key: model.key,
      displayName: model.displayName,
      ...coverageOf(snapshot, model.key),
    })),
  }
}
