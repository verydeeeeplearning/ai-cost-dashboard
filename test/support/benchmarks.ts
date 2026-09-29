import { ApplicationError } from '@/application/errors'
import type { BenchmarkRepository } from '@/application/ports/benchmark-repository'
import type { SelfHostCandidateRepository } from '@/application/ports/self-host-candidate-repository'
import {
  summarizeSnapshot,
  type BenchmarkSnapshot,
  type BenchmarkSummary,
  type SnapshotCurve,
} from '@/application/reference-data/benchmark-snapshot'
import type { SelfHostCandidate } from '@/application/reference-data/self-host-candidate'
import {
  benchmarkGroupId,
  type BenchmarkGroupKey,
} from '@/domain/platform/benchmarks/benchmark-group'
import { d } from './values'

const RUN = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/1'

/** 곡선 1개다. points는 [응답 속도, GPU당 초당 토큰, 동시 요청 수]다. */
export function syntheticCurve(
  key: Partial<BenchmarkGroupKey>,
  points: readonly (readonly [string, string, number])[] = [
    ['20', '1200', 64],
    ['30', '1000', 32],
    ['60', '500', 8],
  ],
): SnapshotCurve {
  const full: BenchmarkGroupKey = {
    model: 'alpha-bench',
    hardwareId: 'b200',
    framework: 'sglang',
    precision: 'fp8',
    specDecoding: 'none',
    disaggregated: false,
    benchmarkType: 'fixed',
    isl: 8192,
    osl: 1024,
    date: '2026-09-20',
    ...key,
  }
  return {
    id: benchmarkGroupId(full),
    key: full,
    image: 'lmsysorg/sglang:v0.5.14',
    runUrl: RUN,
    points: points.map(([interactivity, throughput, concurrency]) => ({
      interactivity: d(interactivity),
      throughput: d(throughput),
      concurrency,
      runUrl: RUN,
    })),
    dominatedCount: 0,
    reducedCount: 0,
  }
}

const hardware = (id: string, vendor: 'nvidia' | 'amd', name: string, rental: string) => ({
  id,
  vendor,
  name,
  memoryGb: d('192'),
  rentalUnits: [d('1'), d('8')],
  referenceCostPerHour: { owning: d('1'), rental: d(rental) },
})

/**
 * 합성 스냅숏이다. alpha-bench는 8k/1k에서 B200·H100, 1k/1k에서 B200을 측정했고, omega-bench는 8k/1k에서 MI355X만
 * 측정했다.
 */
export function syntheticSnapshot(overrides: Partial<BenchmarkSnapshot> = {}): BenchmarkSnapshot {
  return {
    snapshotId: 'inferencex-2026-09-29',
    contentHash: 'a'.repeat(64),
    source: {
      name: 'SemiAnalysis InferenceX™',
      apiBaseUrl: 'https://inferencex.semianalysis.com/api/v1',
      apiVersion: 'v1',
      retrievedAt: '2026-09-29',
      requests: [
        {
          url: 'https://inferencex.semianalysis.com/api/v1/views/options',
          bytes: 1,
          retrievedAt: '2026-09-29T05:00:00.000Z',
        },
      ],
    },
    models: [
      { key: 'alpha-bench', displayName: 'Alpha-Bench' },
      { key: 'omega-bench', displayName: 'Omega-Bench' },
    ],
    hardware: [
      hardware('h100', 'nvidia', 'H100', '2'),
      hardware('b200', 'nvidia', 'B200', '3.7'),
      hardware('mi355x', 'amd', 'MI355X', '2.9'),
    ],
    scenarios: [
      { id: '1k/1k', benchmarkType: 'fixed', isl: 1024, osl: 1024, active: false },
      { id: '8k/1k', benchmarkType: 'fixed', isl: 8192, osl: 1024, active: true },
      { id: 'agentic-traces', benchmarkType: 'agentx', isl: null, osl: null, active: true },
    ],
    curves: [
      syntheticCurve({}),
      syntheticCurve({ hardwareId: 'h100', date: '2026-09-18' }, [
        ['20', '500', 64],
        ['40', '300', 16],
      ]),
      syntheticCurve({ isl: 1024, osl: 1024 }),
      syntheticCurve({
        model: 'omega-bench',
        hardwareId: 'mi355x',
        precision: 'fp4',
        date: '2026-09-25',
      }),
    ],
    excluded: [],
    ...overrides,
  }
}

/** 합성 후보 모델이다. beta-bench는 모델 목록의 Beta와 이름이 같지만 목록 ID를 연결하지 않았다. */
export function syntheticCandidates(): readonly SelfHostCandidate[] {
  return [
    {
      benchmarkModelKey: 'alpha-bench',
      benchmarkModelName: 'Alpha-Bench',
      company: 'Open Lab',
      qualityTier: 'balanced',
      qualityBasis: '모델 목록의 등급이다.',
      catalogModelId: 'alpha',
    },
    {
      benchmarkModelKey: 'omega-bench',
      benchmarkModelName: 'Omega-Bench',
      company: 'Omega Lab',
      qualityTier: 'flagship',
      qualityBasis: '모델 목록에 없으므로 계획 초안의 분류를 유지한다.',
    },
  ]
}

export class FakeBenchmarkRepository implements BenchmarkRepository {
  constructor(private readonly snapshot: BenchmarkSnapshot = syntheticSnapshot()) {}

  async getSnapshot(snapshotId: string = this.snapshot.snapshotId): Promise<BenchmarkSnapshot> {
    return this.require(snapshotId)
  }

  /** 모델 목록 시험이 스냅숏 전체 조회 여부를 확인하므로, getSnapshot을 거치지 않는다. */
  async getSummary(snapshotId: string = this.snapshot.snapshotId): Promise<BenchmarkSummary> {
    return summarizeSnapshot(this.require(snapshotId))
  }

  private require(snapshotId: string): BenchmarkSnapshot {
    if (snapshotId !== this.snapshot.snapshotId) {
      throw new ApplicationError(
        'BENCHMARK_SNAPSHOT_NOT_FOUND',
        `벤치마크 스냅숏이 없다: ${snapshotId}`,
      )
    }
    return this.snapshot
  }
}

export class FakeSelfHostCandidateRepository implements SelfHostCandidateRepository {
  constructor(private readonly candidates: readonly SelfHostCandidate[] = syntheticCandidates()) {}

  async listCandidates(): Promise<readonly SelfHostCandidate[]> {
    return this.candidates
  }
}
