import { JsonBenchmarkRepository } from './json-benchmark-repository'
import { JsonCandidateModelRepository } from './json-candidate-model-repository'
import { JsonGpuPriceCatalogRepository } from './json-gpu-price-catalog-repository'

/** 번들에 포함한 최신 벤치마크 스냅숏 ID다. 새 스냅숏을 커밋하면, 이 값과 불러오기 목록을 갱신한다. */
export const LATEST_BENCHMARK_SNAPSHOT_ID = 'inferencex-2026-09-29'

/**
 * 번들 벤치마크 스냅숏 저장소를 만든다. 스냅숏 JSON은 크기가 크므로(약 270KB, gzip 약 40KB) 정적으로 가져오지 않고,
 * 처음 조회할 때 동적으로 불러온다. 또한 모델 목록 화면은 요약 JSON(약 2KB)만 불러오므로, 스냅숏 전체는 하드웨어
 * 비교 화면에서만 내려받는다.
 */
export function createBundledBenchmarkRepository(): JsonBenchmarkRepository {
  return new JsonBenchmarkRepository(
    {
      [LATEST_BENCHMARK_SNAPSHOT_ID]: () =>
        import('./benchmarks/2026-09-29-inferencex.json').then((module) => module.default),
    },
    LATEST_BENCHMARK_SNAPSHOT_ID,
    {
      [LATEST_BENCHMARK_SNAPSHOT_ID]: () =>
        import('./benchmarks/2026-09-29-inferencex-summary.json').then((module) => module.default),
    },
  )
}

/** 번들 자체 운영 후보 모델 저장소를 만든다. 후보 목록도 처음 조회할 때 동적으로 불러온다. */
export function createBundledCandidateRepository(): JsonCandidateModelRepository {
  return new JsonCandidateModelRepository(() =>
    import('./benchmarks/candidate-models.json').then((module) => module.default),
  )
}

/** 번들 GPU 가격 목록 저장소를 만든다. 가격 목록도 처음 조회할 때 동적으로 불러온다. */
export function createBundledGpuPriceRepository(): JsonGpuPriceCatalogRepository {
  return new JsonGpuPriceCatalogRepository(() =>
    import('./gpu-prices/2026-09.json').then((module) => module.default),
  )
}
