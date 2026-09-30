import type { ThroughputRevision } from '@/domain/platform/benchmarks/throughput-revision'

export interface BenchmarkCurveFilter {
  /** InferenceX 모델 키다. 예를 들어 minimaxm3이다. */
  readonly model?: string
  /** 기본 하드웨어 키다. 예를 들어 b200이다. */
  readonly hardware?: string
  /** 이전 페이지의 마지막 논리 키다. */
  readonly cursor?: string
  readonly limit: number
}

/**
 * 공개 발행한 성능 곡선의 읽기 포트다(UC25, UC26). 공개 범위의 발행 릴리스에 포함된 곡선만 반환하고, 조직 계약
 * 릴리스와 발행하지 않은 개정은 없는 것으로 본다.
 */
export interface PublishedBenchmarkReader {
  /** 공개 현재 버전이다. 아직 발행한 버전이 없으면 null이다. */
  currentPublicReleaseId(): Promise<string | null>
  /**
   * 공개 발행 릴리스의 곡선을 논리 키 순서로 반환한다. publishedAt은 릴리스의 발행 시각(ISO 8601)이다. 공개 발행
   * 릴리스가 아니면 null이다.
   */
  listReleaseCurves(
    releaseId: string,
    filter: BenchmarkCurveFilter,
  ): Promise<{
    readonly items: readonly ThroughputRevision[]
    readonly nextCursor: string | null
    readonly publishedAt: string
  } | null>
  /** 공개 발행 릴리스에 포함된 곡선이다. 릴리스에 없으면 null이다. */
  findReleaseCurve(releaseId: string, revisionId: string): Promise<ThroughputRevision | null>
  /** 공개 발행 릴리스 중 하나 이상에 포함된 곡선이다. 없으면 null이다. */
  findPublishedCurve(revisionId: string): Promise<ThroughputRevision | null>
}
