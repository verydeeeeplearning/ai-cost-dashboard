import { ApplicationError } from '@/application/errors'
import type { ModelPerformanceRepository } from '@/application/ports/model-performance-repository'
import type {
  ModelPerformanceRecord,
  ModelPerformanceSnapshot,
} from '@/application/reference-data/model-performance-snapshot'
import { Decimal } from '@/domain/value-objects/decimal'

const d = Decimal.parse

function record(
  catalogModelId: string,
  sourceModel: string,
  eci: readonly [string, string, string],
  gpqa?: string,
): ModelPerformanceRecord {
  return {
    subject: { kind: 'catalog', catalogModelId },
    sourceModel,
    organization: 'Lab',
    accessibility: 'Open weights',
    releaseDate: '2026-01-01',
    scores: [
      { metric: 'eci', value: d(eci[0]), low: d(eci[1]), high: d(eci[2]) },
      ...(gpqa === undefined ? [] : [{ metric: 'gpqa_diamond' as const, value: d(gpqa) }]),
    ],
  }
}

/**
 * 합성 모델 목록(alpha, beta, gamma, delta)에 대응하는 합성 성능 스냅숏이다. Gamma(Basic)의 ECI가 Alpha(Balanced)보다
 * 신뢰 구간을 넘어 높고, Beta는 GPQA 점수가 없으며, Delta는 대응하지 않았다.
 */
export function syntheticPerformanceSnapshot(
  overrides: Partial<ModelPerformanceSnapshot> = {},
): ModelPerformanceSnapshot {
  return {
    snapshotId: 'epoch-2026-09-30',
    source: {
      name: 'Epoch AI',
      title: 'Capabilities & benchmarking',
      url: 'https://epoch.ai/benchmarks',
      license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      citation: 'Epoch AI, ‘Capabilities & benchmarking’.',
      retrievedAt: '2026-09-30',
    },
    metrics: [
      { id: 'eci', name: 'ECI', kind: 'index' },
      { id: 'gpqa_diamond', name: 'GPQA diamond', kind: 'accuracy' },
    ],
    models: [
      record('alpha', 'Alpha Epoch', ['140', '138', '142'], '0.7'),
      record('beta', 'Beta Epoch', ['150', '148', '152']),
      record('gamma', 'Gamma Epoch', ['145', '144', '146'], '0.6'),
    ],
    excluded: [
      {
        subject: { kind: 'catalog', catalogModelId: 'delta' },
        reason: 'not_mapped',
        note: '같은 이름이 없다.',
      },
    ],
    ...overrides,
  }
}

/** 스냅숏 1개를 제공하는 모의 저장소다. 다른 스냅숏 ID는 없다고 거부한다. */
export class FakeModelPerformanceRepository implements ModelPerformanceRepository {
  constructor(
    private readonly snapshot: ModelPerformanceSnapshot = syntheticPerformanceSnapshot(),
  ) {}

  async getSnapshot(snapshotId?: string): Promise<ModelPerformanceSnapshot> {
    if (snapshotId !== undefined && snapshotId !== this.snapshot.snapshotId) {
      throw new ApplicationError(
        'MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND',
        `모델 성능 스냅숏이 없다: ${snapshotId}`,
      )
    }
    return this.snapshot
  }
}
