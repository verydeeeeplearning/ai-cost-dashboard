import { describe, expect, it } from 'vitest'
import { summarizeSnapshot } from '@/application/reference-data/benchmark-snapshot'
import { syntheticSnapshot } from '../../../support/benchmarks'

describe('summarizeSnapshot', () => {
  it('스냅숏 ID, 내용 해시, 출처 이름과 조회일, 모델별 측정 범위를 스냅숏 모델 순서로 반환한다', () => {
    // Act
    const summary = summarizeSnapshot(syntheticSnapshot())

    // Assert
    expect(summary).toEqual({
      snapshotId: 'inferencex-2026-09-29',
      contentHash: 'a'.repeat(64),
      source: { name: 'SemiAnalysis InferenceX™', retrievedAt: '2026-09-29' },
      models: [
        {
          key: 'alpha-bench',
          displayName: 'Alpha-Bench',
          hardwareIds: ['h100', 'b200'],
          scenarioIds: ['1k/1k', '8k/1k'],
          precisions: ['fp8'],
          latestMeasuredAt: '2026-09-20',
        },
        {
          key: 'omega-bench',
          displayName: 'Omega-Bench',
          hardwareIds: ['mi355x'],
          scenarioIds: ['8k/1k'],
          precisions: ['fp4'],
          latestMeasuredAt: '2026-09-25',
        },
      ],
    })
  })

  it('곡선이 없는 모델은 빈 측정 범위를 반환하고, 최신 측정일을 두지 않는다', () => {
    // Arrange
    const snapshot = syntheticSnapshot()
    const empty = syntheticSnapshot({
      models: [...snapshot.models, { key: 'none-bench', displayName: 'None-Bench' }],
    })

    // Act
    const summary = summarizeSnapshot(empty)

    // Assert
    expect(summary.models.at(-1)).toEqual({
      key: 'none-bench',
      displayName: 'None-Bench',
      hardwareIds: [],
      scenarioIds: [],
      precisions: [],
    })
  })
})
