import type {
  BenchmarkSnapshot,
  BenchmarkSummary,
} from '@/application/reference-data/benchmark-snapshot'

/** 공개 벤치마크 스냅숏을 조회한다. 조회한 스냅숏은 변경하지 않는다. */
export interface BenchmarkRepository {
  /**
   * snapshotId가 없으면, 최신 스냅숏이다. 스냅숏이 없으면, BENCHMARK_SNAPSHOT_NOT_FOUND, 형식이 잘못되었으면,
   * REFERENCE_DATA_INVALID, 파일을 불러오지 못하면, REFERENCE_DATA_UNAVAILABLE 오류로 거부한다.
   */
  getSnapshot(snapshotId?: string): Promise<BenchmarkSnapshot>
  /** 스냅숏의 모델별 측정 범위 요약이다. 오류 규칙은 getSnapshot과 같다. */
  getSummary(snapshotId?: string): Promise<BenchmarkSummary>
}
