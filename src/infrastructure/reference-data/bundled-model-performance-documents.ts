import type { SnapshotLoaders } from './json-benchmark-repository'

export const LATEST_MODEL_PERFORMANCE_SNAPSHOT_ID = 'epoch-2026-10-15'

// 배포한 ID와 원문 연결은 유지합니다. 없는 ID를 최신 원문으로 대체하지 않습니다.
export const MODEL_PERFORMANCE_LOADERS: SnapshotLoaders = {
  'epoch-2026-09-30': () =>
    import('./model-benchmarks/2026-09-30-epoch.json').then((module) => module.default),
  'epoch-2026-10-15': () =>
    import('./model-benchmarks/2026-10-15-epoch.json').then((module) => module.default),
}

export async function loadBundledModelPerformanceDocument(
  snapshotId: string,
): Promise<unknown | null> {
  const loader = Object.hasOwn(MODEL_PERFORMANCE_LOADERS, snapshotId)
    ? MODEL_PERFORMANCE_LOADERS[snapshotId]
    : undefined
  if (loader !== undefined) return loader()
  if (/^mperf-metr-[a-f0-9]{64}$/.test(snapshotId)) {
    const { loadPinnedMetrTimeHorizonDocument } = await import('./pinned-metr-time-horizon-reader')
    return loadPinnedMetrTimeHorizonDocument(snapshotId)
  }
  return null
}
