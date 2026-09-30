import { describe, expect, it } from 'vitest'
import { contentHash } from '@/application/platform/catalog/content-hash'
import { summarizeSnapshot } from '@/application/reference-data/benchmark-snapshot'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import {
  createBundledBenchmarkRepository,
  LATEST_BENCHMARK_SNAPSHOT_ID,
} from '@/infrastructure/reference-data/bundled-benchmarks'
import candidateModels from '@/infrastructure/reference-data/benchmarks/candidate-models.json'
import snapshotFile from '@/infrastructure/reference-data/benchmarks/2026-09-29-inferencex.json'
import summaryFile from '@/infrastructure/reference-data/benchmarks/2026-09-29-inferencex-summary.json'

/**
 * 배포한 스냅숏의 ID와 내용 해시다. 형식 4 시나리오는 스냅숏 ID와 내용 해시를 고정하므로, 새 스냅숏을 추가한 뒤에도
 * 배포한 스냅숏은 같은 ID와 내용 해시로 불러와야 한다. 새 스냅숏을 배포하면, 배포한 스냅숏 목록에 항목을 추가한다.
 */
const RELEASED_SNAPSHOTS = [
  {
    snapshotId: 'inferencex-2026-09-29',
    contentHash: '535bb8fe6c298a720dc8bfe0e40b77f73ed4fb078d3b888c7d95b1c21096c126',
  },
]

describe('번들 벤치마크 스냅숏', () => {
  it('최신 스냅숏은 후보 모델 4개의 곡선을 포함하고, 저장소 검사를 통과한다', async () => {
    // Act
    const snapshot = await createBundledBenchmarkRepository().getSnapshot()

    // Assert
    expect(snapshot.snapshotId).toBe(LATEST_BENCHMARK_SNAPSHOT_ID)
    expect(snapshot.models.map(({ key }) => key)).toEqual(
      candidateModels.candidates.map(({ benchmarkModelKey }) => benchmarkModelKey),
    )
    for (const { key } of snapshot.models) {
      expect(snapshot.curves.some((curve) => curve.key.model === key)).toBe(true)
    }
  })

  it('내용 해시는 해시 필드를 제외한 문서의 SHA-256과 같다', async () => {
    // Arrange
    const { contentHash: recorded, ...rest } = snapshotFile

    // Act
    const actual = await contentHash(rest, new Sha256Hasher())

    // Assert
    expect(actual).toBe(recorded)
  })

  it('모든 곡선과 측정점에 실행 링크가 있고, 출처에 조회일, API 버전, 요청 기록이 있다', async () => {
    // Act
    const snapshot = await createBundledBenchmarkRepository().getSnapshot()

    // Assert
    expect(
      snapshot.curves.filter((curve) => curve.points.some(({ runUrl }) => runUrl === undefined)),
    ).toEqual([])
    expect(snapshot.source).toMatchObject({
      name: 'SemiAnalysis InferenceX™',
      apiVersion: 'v1',
      retrievedAt: '2026-09-29',
    })
    expect(snapshot.source.requests).toHaveLength(2 + candidateModels.candidates.length)
  })

  it('스냅숏 요약 파일은 스냅숏에서 만든 요약과 같고, 모델 목록 화면이 불러오는 요약은 4KB보다 작다', async () => {
    // Arrange
    const repository = createBundledBenchmarkRepository()

    // Act
    const summary = await repository.getSummary()

    // Assert
    expect(summary).toEqual(summarizeSnapshot(await repository.getSnapshot()))
    expect(summaryFile.contentHash).toBe(snapshotFile.contentHash)
    expect(JSON.stringify(summaryFile).length).toBeLessThan(4096)
  })

  it.each(RELEASED_SNAPSHOTS)(
    '배포한 스냅숏 $snapshotId 는 같은 ID와 내용 해시로 불러온다',
    async ({ snapshotId, contentHash: released }) => {
      // Act
      const snapshot = await createBundledBenchmarkRepository().getSnapshot(snapshotId)

      // Assert
      expect(snapshot.snapshotId).toBe(snapshotId)
      expect(snapshot.contentHash).toBe(released)
    },
  )
})
