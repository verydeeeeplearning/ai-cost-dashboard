import { describe, expect, it } from 'vitest'
import { ApplicationError } from '@/application/errors'
import type { PublishedBenchmarkReader } from '@/application/platform/ports/published-benchmarks'
import {
  benchmarkGroupId,
  type BenchmarkGroupKey,
} from '@/domain/platform/benchmarks/benchmark-group'
import type { ThroughputRevision } from '@/domain/platform/benchmarks/throughput-revision'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { LATEST_BENCHMARK_SNAPSHOT_ID } from '@/infrastructure/reference-data/bundled-benchmarks'
import {
  ReleaseBenchmarkRepository,
  releaseIdOfSnapshot,
  releaseSnapshotIdOf,
} from '@/infrastructure/reference-data/release-benchmark-snapshots'

const RELEASE = 'pub-20260930-0123456789ab'
const RUN = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/1/attempts/1'

function revision(
  overrides: Partial<BenchmarkGroupKey> & { readonly id?: string } = {},
): ThroughputRevision {
  const { id = '00000000-0000-4000-8000-000000000901', ...keyOverrides } = overrides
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
    ...keyOverrides,
  }
  const curveId = benchmarkGroupId(key)
  return {
    ...key,
    id,
    scope: { kind: 'public' },
    logicalKey: `benchmark:${curveId}`,
    contentHash: 'a'.repeat(64),
    payloadVersion: 1,
    curveId,
    metrics: {
      interactivity: 'mean_intvty',
      throughput: 'tput_per_gpu',
      unit: 'tokens_per_second_per_gpu',
    },
    selectionRule: 'pareto-frontier/max-64',
    points: [
      { interactivity: '40', throughput: '1500', concurrency: 64, runUrl: RUN },
      { interactivity: '200', throughput: '100', concurrency: 1, runUrl: `${RUN}/other` },
    ],
    sourceRowCount: 12,
    dominatedCount: 10,
    reducedCount: 0,
    runUrl: RUN,
    evidenceIds: ['00000000-0000-4000-8000-000000000701'],
  }
}

/** 공개 릴리스 1개의 곡선을 반환하는 가짜 읽기다. 조회 횟수를 기록한다. */
function reader(
  releases: Readonly<Record<string, readonly ThroughputRevision[]>>,
  current: string | null,
) {
  const calls: string[] = []
  const port: PublishedBenchmarkReader = {
    currentPublicReleaseId: async () => current,
    listReleaseCurves: async (releaseId) => {
      calls.push(releaseId)
      const curves = releases[releaseId]
      return curves === undefined
        ? null
        : { items: curves, nextCursor: null, publishedAt: '2026-09-30T01:02:03.000Z' }
    },
    findReleaseCurve: async () => null,
    findPublishedCurve: async () => null,
  }
  return { port, calls }
}

const repository = (port: PublishedBenchmarkReader) =>
  new ReleaseBenchmarkRepository({ reader: port, hasher: new Sha256Hasher() })

describe('발행 성능 곡선의 릴리스 스냅숏(2C 5-7)', () => {
  it('릴리스 ID는 스냅숏 ID 규칙(영문 소문자·숫자·하이픈, 64자)에 맞을 때만 스냅숏 ID로 바꾼다', () => {
    // Act & Assert
    expect(releaseSnapshotIdOf(RELEASE)).toBe(`release-${RELEASE}`)
    expect(releaseIdOfSnapshot(`release-${RELEASE}`)).toBe(RELEASE)
    expect(releaseIdOfSnapshot(LATEST_BENCHMARK_SNAPSHOT_ID)).toBeNull()
    expect(releaseSnapshotIdOf('Pub_upper')).toBeNull()
    expect(releaseSnapshotIdOf('p'.repeat(57))).toBeNull()
  })

  it('발행 곡선을 번들 스냅숏과 같은 형식으로 만들고, 곡선마다 개정 ID를 기록하며, 목록 밖 GPU는 제외 사유로 남긴다', async () => {
    // Arrange
    const { port } = reader(
      {
        [RELEASE]: [
          revision(),
          revision({ id: '00000000-0000-4000-8000-000000000902', hardwareId: 'mi350x' }),
        ],
      },
      RELEASE,
    )

    // Act
    const snapshot = await repository(port).getSnapshot(`release-${RELEASE}`)
    const document = await repository(port).document(`release-${RELEASE}`)

    // Assert
    expect(snapshot.snapshotId).toBe(`release-${RELEASE}`)
    expect(snapshot.source.retrievedAt).toBe('2026-09-30')
    expect(snapshot.hardware.map(({ id }) => id)).toContain('b200')
    expect(snapshot.curves).toHaveLength(1)
    expect(snapshot.curves[0]).toMatchObject({
      id: revision().curveId,
      revisionId: '00000000-0000-4000-8000-000000000901',
      runUrl: RUN,
      dominatedCount: 10,
    })
    expect(snapshot.curves[0]!.points.map((point) => point.runUrl)).toEqual([RUN, `${RUN}/other`])
    expect(snapshot.excluded).toEqual([
      { model: 'minimaxm3', reason: 'HARDWARE_NOT_IN_CATALOG', count: 1 },
    ])
    expect(document?.curves[0]?.points[0]).toEqual(['40', '1500', 64])
    expect(document?.contentHash).toBe(snapshot.contentHash)
    expect(snapshot.contentHash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('같은 릴리스는 같은 내용 해시를 만들고, 곡선이 다르면 해시가 다르다', async () => {
    // Arrange
    const first = reader({ [RELEASE]: [revision()] }, RELEASE).port
    const again = reader({ [RELEASE]: [revision()] }, RELEASE).port
    const changed = reader({ [RELEASE]: [revision({ date: '2026-09-02' })] }, RELEASE).port

    // Act
    const hashes = await Promise.all(
      [first, again, changed].map(
        async (port) => (await repository(port).getSnapshot(`release-${RELEASE}`)).contentHash,
      ),
    )

    // Assert
    expect(hashes[0]).toBe(hashes[1])
    expect(hashes[2]).not.toBe(hashes[0])
  })

  it('최신 스냅숏은 곡선이 있는 공개 현재 버전이고, 곡선이 없으면 번들 최신 스냅숏이다', async () => {
    // Arrange
    const withCurves = reader({ [RELEASE]: [revision()] }, RELEASE).port
    const empty = reader({ [RELEASE]: [] }, RELEASE)
    const unpublished = reader({}, null).port

    // Act
    const latest = await repository(withCurves).getSnapshot()
    const emptyRepository = repository(empty.port)
    const fallback = await emptyRepository.latestSnapshotId()
    await emptyRepository.latestSnapshotId()
    const none = await repository(unpublished).latestSnapshotId()

    // Assert
    expect(latest.snapshotId).toBe(`release-${RELEASE}`)
    expect([fallback, none]).toEqual([LATEST_BENCHMARK_SNAPSHOT_ID, LATEST_BENCHMARK_SNAPSHOT_ID])
    expect(empty.calls).toEqual([RELEASE])
  })

  it('번들 스냅숏 ID는 형식 4의 기존 스냅숏과 내용 해시를 그대로 반환하고, 없는 릴리스는 스냅숏 없음이다', async () => {
    // Arrange
    const { port } = reader({ [RELEASE]: [revision()] }, RELEASE)

    // Act
    const bundled = await repository(port).getSnapshot(LATEST_BENCHMARK_SNAPSHOT_ID)
    const missing = repository(port).getSnapshot('release-pub-20260101-000000000000')

    // Assert
    expect(bundled.contentHash).toBe(
      '535bb8fe6c298a720dc8bfe0e40b77f73ed4fb078d3b888c7d95b1c21096c126',
    )
    await expect(missing).rejects.toSatisfy(
      (error) => error instanceof ApplicationError && error.code === 'BENCHMARK_SNAPSHOT_NOT_FOUND',
    )
    expect(await repository(port).document(LATEST_BENCHMARK_SNAPSHOT_ID)).toBeNull()
  })
})
