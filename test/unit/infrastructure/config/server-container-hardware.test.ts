import { describe, expect, it } from 'vitest'
import { createServerContainer } from '@/infrastructure/config/server-container'
import { LATEST_BENCHMARK_SNAPSHOT_ID } from '@/infrastructure/reference-data/bundled-benchmarks'

describe('서버 구성 루트의 하드웨어 대안 자료', () => {
  it('저장 개정본 계산에 브라우저 앱과 같은 번들 벤치마크 스냅숏과 자체 운영 후보 모델을 제공한다', async () => {
    // Arrange
    const container = createServerContainer({}, { log: () => undefined })

    // Act
    const snapshot = await container.hardware.benchmarks.getSnapshot(LATEST_BENCHMARK_SNAPSHOT_ID)
    const candidates = await container.hardware.candidates.listCandidates()

    // Assert
    expect(snapshot?.snapshotId).toBe(LATEST_BENCHMARK_SNAPSHOT_ID)
    expect(candidates?.map(({ benchmarkModelKey }) => benchmarkModelKey)).toContain('qwen3.5')
  })
})
