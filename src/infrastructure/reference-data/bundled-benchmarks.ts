import {
  JsonBenchmarkRepository,
  type SnapshotLoaders,
  type SnapshotResolver,
} from './json-benchmark-repository'
import { JsonCandidateModelRepository } from './json-candidate-model-repository'
import { JsonGpuPriceCatalogRepository } from './json-gpu-price-catalog-repository'
import { JsonModelPerformanceRepository } from './json-model-performance-repository'

/**
 * 번들에 포함한 최신 벤치마크 스냅숏 ID다. 새 스냅숏을 커밋하면, 불러오기 목록 2개에 새 스냅숏 ID의 항목을 추가한 뒤
 * 최신 스냅숏 ID를 바꾼다.
 */
export const LATEST_BENCHMARK_SNAPSHOT_ID = 'inferencex-2026-09-29'

/**
 * 스냅숏 ID별 스냅숏 JSON의 불러오기 목록이다. 형식 4 시나리오는 스냅숏 ID와 내용 해시를 고정하므로, 배포한 항목은
 * 삭제하거나 다른 파일로 바꾸지 않는다. 따라서 키는 최신 스냅숏 ID 상수가 아니라 스냅숏 ID 문자열로 기록한다.
 */
const SNAPSHOT_LOADERS: SnapshotLoaders = {
  'inferencex-2026-09-29': () =>
    import('./benchmarks/2026-09-29-inferencex.json').then((module) => module.default),
}

/** 스냅숏 ID별 측정 범위 요약 JSON의 불러오기 목록이다. 요약이 없는 스냅숏은 저장소가 스냅숏에서 요약을 만든다. */
const SUMMARY_LOADERS: SnapshotLoaders = {
  'inferencex-2026-09-29': () =>
    import('./benchmarks/2026-09-29-inferencex-summary.json').then((module) => module.default),
}

/**
 * 번들 벤치마크 스냅숏 저장소를 만든다. 스냅숏 JSON은 크기가 크므로(약 270KB, gzip 약 40KB) 정적으로 가져오지 않고,
 * 처음 조회할 때 동적으로 불러온다. 또한 모델 목록 화면은 요약 JSON(약 2KB)만 불러오므로, 스냅숏 전체는 하드웨어
 * 비교 화면과 하드웨어 대안의 계산에서만 내려받는다. resolve는 발행 릴리스 스냅숏처럼 번들에 없는 스냅숏을 읽는다.
 */
export function createBundledBenchmarkRepository(
  resolve?: SnapshotResolver,
): JsonBenchmarkRepository {
  return new JsonBenchmarkRepository(
    SNAPSHOT_LOADERS,
    LATEST_BENCHMARK_SNAPSHOT_ID,
    SUMMARY_LOADERS,
    resolve,
  )
}

/**
 * 번들 최신 스냅숏의 JSON 원문이다. 발행 릴리스 스냅숏은 이 원문의 모델, 하드웨어, 측정 시나리오, 출처 이름을
 * 사용한다.
 */
export function loadLatestBundledSnapshotDocument(): Promise<unknown> {
  return SNAPSHOT_LOADERS[LATEST_BENCHMARK_SNAPSHOT_ID]!()
}

/** 번들 자체 운영 후보 모델 저장소를 만든다. 후보 목록도 처음 조회할 때 동적으로 불러온다. */
export function createBundledCandidateRepository(): JsonCandidateModelRepository {
  return new JsonCandidateModelRepository(() =>
    import('./benchmarks/candidate-models.json').then((module) => module.default),
  )
}

/** 번들에 포함한 GPU 가격 목록 ID다. 목록 파일을 바꾸면, 파일의 catalogId와 함께 바꾼다. */
export const LATEST_GPU_PRICE_CATALOG_ID = 'gpu-prices-2026-10'

/** 번들 GPU 가격 목록 저장소를 만든다. 가격 목록도 처음 조회할 때 동적으로 불러온다. */
export function createBundledGpuPriceRepository(): JsonGpuPriceCatalogRepository {
  return new JsonGpuPriceCatalogRepository(() =>
    import('./gpu-prices/2026-10.json').then((module) => module.default),
  )
}

/** 번들에 포함한 최신 모델 성능 스냅숏 ID다. 새 스냅숏을 커밋하면, 불러오기 목록에 항목을 추가한 뒤 바꾼다. */
export const LATEST_MODEL_PERFORMANCE_SNAPSHOT_ID = 'epoch-2026-09-30'

/**
 * 모델 성능 스냅숏 ID별 JSON의 불러오기 목록이다. 공유 링크가 스냅숏 ID를 기록할 수 있으므로, 배포한 항목은 삭제하지
 * 않고, 키는 스냅숏 ID 문자열로 기록한다.
 */
const MODEL_PERFORMANCE_LOADERS: SnapshotLoaders = {
  'epoch-2026-09-30': () =>
    import('./model-benchmarks/2026-09-30-epoch.json').then((module) => module.default),
}

/** 번들 최신 모델 성능 스냅숏의 JSON 원문을 불러온다. 성능 자료 변경 확인(2D 7-4)이 원문 해시를 비교한다. */
export function loadLatestModelPerformanceDocument(): Promise<unknown> {
  return MODEL_PERFORMANCE_LOADERS[LATEST_MODEL_PERFORMANCE_SNAPSHOT_ID]!()
}

/** 지정한 번들만 조회한다. 없는 ID는 최신 파일로 대체하지 않는다. */
export async function loadBundledModelPerformanceDocument(
  snapshotId: string,
): Promise<unknown | null> {
  const loader = Object.hasOwn(MODEL_PERFORMANCE_LOADERS, snapshotId)
    ? MODEL_PERFORMANCE_LOADERS[snapshotId]
    : undefined
  return loader === undefined ? null : loader()
}

/** 번들 모델 성능 저장소를 만든다. 스냅숏(약 15KB)은 모델 성능 화면에서 처음 조회할 때 불러온다. */
export function createBundledModelPerformanceRepository(): JsonModelPerformanceRepository {
  return new JsonModelPerformanceRepository(
    MODEL_PERFORMANCE_LOADERS,
    LATEST_MODEL_PERFORMANCE_SNAPSHOT_ID,
  )
}
