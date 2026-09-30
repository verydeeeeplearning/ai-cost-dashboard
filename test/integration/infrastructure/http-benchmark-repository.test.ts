import { describe, expect, it } from 'vitest'
import { ApplicationError } from '@/application/errors'
import {
  benchmarkGroupId,
  type BenchmarkGroupKey,
} from '@/domain/platform/benchmarks/benchmark-group'
import type { ThroughputRevision } from '@/domain/platform/benchmarks/throughput-revision'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { benchmarkSnapshotSchema } from '@/infrastructure/reference-data/benchmark-snapshot-schema'
import base from '@/infrastructure/reference-data/benchmarks/2026-09-29-inferencex.json'
import { LATEST_BENCHMARK_SNAPSHOT_ID } from '@/infrastructure/reference-data/bundled-benchmarks'
import { HttpBenchmarkRepository } from '@/infrastructure/reference-data/http-benchmark-repository'
import { releaseBenchmarkDocument } from '@/infrastructure/reference-data/release-benchmark-snapshots'

const RELEASE = 'pub-20260930-0123456789ab'
const SNAPSHOT = `release-${RELEASE}`

const key: BenchmarkGroupKey = {
  model: 'minimaxm3',
  hardwareId: 'b200',
  framework: 'vllm',
  precision: 'fp8',
  specDecoding: 'mtp',
  disaggregated: false,
  benchmarkType: 'fixed',
  isl: 8192,
  osl: 1024,
  date: '2026-09-01',
}
const curve: ThroughputRevision = {
  ...key,
  id: '00000000-0000-4000-8000-000000000901',
  scope: { kind: 'public' },
  logicalKey: `benchmark:${benchmarkGroupId(key)}`,
  contentHash: 'a'.repeat(64),
  payloadVersion: 1,
  curveId: benchmarkGroupId(key),
  metrics: {
    interactivity: 'mean_intvty',
    throughput: 'tput_per_gpu',
    unit: 'tokens_per_second_per_gpu',
  },
  selectionRule: 'pareto-frontier/max-64',
  points: [
    { interactivity: '40', throughput: '1500', concurrency: 64 },
    { interactivity: '200', throughput: '100', concurrency: 1 },
  ],
  sourceRowCount: 2,
  dominatedCount: 0,
  reducedCount: 0,
  evidenceIds: ['00000000-0000-4000-8000-000000000701'],
}

async function releaseDocument() {
  return releaseBenchmarkDocument(
    { releaseId: RELEASE, publishedAt: '2026-09-30T00:00:00.000Z', curves: [curve] },
    benchmarkSnapshotSchema.parse(base),
    new Sha256Hasher(),
  )
}

/** 경로별 응답을 정한 가짜 조회 함수다. 요청한 경로를 기록한다. */
function fetcher(responses: Readonly<Record<string, { status: number; body: unknown }>>) {
  const paths: string[] = []
  return {
    paths,
    fetchJson: async (path: string) => {
      paths.push(path)
      return responses[path] ?? { status: 503, body: null }
    },
  }
}

const current = (benchmarkSnapshotId: string) => ({
  getCurrent: async () => ({
    priceReleaseId: RELEASE,
    benchmarkSnapshotId,
    gpuPriceCatalogId: 'gpu-prices-2026-09',
    modelPerformanceSnapshotId: 'epoch-2026-09-30',
  }),
})

describe('브라우저의 성능 스냅숏 조회(2C 5-7)', () => {
  it('릴리스 스냅숏은 K4로 읽고, 번들 스냅숏은 요청하지 않으며, 같은 스냅숏은 다시 요청하지 않는다', async () => {
    // Arrange
    const { paths, fetchJson } = fetcher({
      [`/api/benchmarks/snapshots/${SNAPSHOT}`]: { status: 200, body: await releaseDocument() },
    })
    const repository = new HttpBenchmarkRepository(fetchJson, current(SNAPSHOT))

    // Act
    const release = await repository.getSnapshot(SNAPSHOT)
    await repository.getSnapshot(SNAPSHOT)
    const bundled = await repository.getSnapshot(LATEST_BENCHMARK_SNAPSHOT_ID)

    // Assert
    expect(release.curves.map(({ revisionId }) => revisionId)).toEqual([curve.id])
    expect(bundled.snapshotId).toBe(LATEST_BENCHMARK_SNAPSHOT_ID)
    expect(paths).toEqual([`/api/benchmarks/snapshots/${SNAPSHOT}`])
  })

  it('최신 스냅숏은 현재 자료 묶음의 성능 스냅숏이고, 읽지 못하면 번들 최신 스냅숏을 사용한다', async () => {
    // Arrange
    const ok = fetcher({
      [`/api/benchmarks/snapshots/${SNAPSHOT}`]: { status: 200, body: await releaseDocument() },
    })
    const down = fetcher({})

    // Act
    const latest = await new HttpBenchmarkRepository(ok.fetchJson, current(SNAPSHOT)).getSnapshot()
    const fallback = await new HttpBenchmarkRepository(
      down.fetchJson,
      current(SNAPSHOT),
    ).getSnapshot()
    const summary = await new HttpBenchmarkRepository(ok.fetchJson, current(SNAPSHOT)).getSummary()

    // Assert
    expect(latest.snapshotId).toBe(SNAPSHOT)
    expect(fallback.snapshotId).toBe(LATEST_BENCHMARK_SNAPSHOT_ID)
    expect(summary.snapshotId).toBe(SNAPSHOT)
  })

  it('지정한 릴리스 스냅숏이 없으면 스냅숏 없음이고, 대체 스냅숏을 사용하지 않는다', async () => {
    // Arrange
    const { fetchJson } = fetcher({
      [`/api/benchmarks/snapshots/${SNAPSHOT}`]: { status: 404, body: null },
    })

    // Act
    const missing = new HttpBenchmarkRepository(fetchJson, current(SNAPSHOT)).getSnapshot(SNAPSHOT)

    // Assert
    await expect(missing).rejects.toSatisfy(
      (error) => error instanceof ApplicationError && error.code === 'BENCHMARK_SNAPSHOT_NOT_FOUND',
    )
  })
})
