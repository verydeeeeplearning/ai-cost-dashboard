import type { ModelPerformanceSnapshot } from '@/application/reference-data/model-performance-snapshot'
import type { VersionedModelPerformanceSnapshot } from '@/application/reference-data/model-performance-v3'
export interface ModelPerformanceReadContext {
  readonly organizationId: string
  readonly actorUserId: string
}

/** 현재 권한으로 성능 스냅숏을 조회한다. 조직 권한을 다시 검사하고, 불변 내용을 보존한다. */
export interface ModelPerformanceRepository {
  /** 형식3을 명시적으로 읽습니다. 구형 계산으로 변환하지 않습니다. */
  getVersionedSnapshot?(
    snapshotId?: string,
    context?: ModelPerformanceReadContext,
  ): Promise<VersionedModelPerformanceSnapshot>
  /**
   * snapshotId가 없으면, 최신 스냅숏이다. 스냅숏이 없으면, MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND, 형식이 잘못되었으면,
   * REFERENCE_DATA_INVALID, 파일을 불러오지 못하면, REFERENCE_DATA_UNAVAILABLE 오류로 거부한다.
   */
  getSnapshot(
    snapshotId?: string,
    context?: ModelPerformanceReadContext,
  ): Promise<ModelPerformanceSnapshot>
}
