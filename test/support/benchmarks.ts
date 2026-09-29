import { ApplicationError } from '@/application/errors'
import type { BenchmarkRepository } from '@/application/ports/benchmark-repository'
import type { GpuPriceCatalogRepository } from '@/application/ports/gpu-price-catalog-repository'
import type { SelfHostCandidateRepository } from '@/application/ports/self-host-candidate-repository'
import {
  summarizeSnapshot,
  type BenchmarkSnapshot,
  type BenchmarkSummary,
  type SnapshotCurve,
} from '@/application/reference-data/benchmark-snapshot'
import type { GpuPriceCatalog } from '@/application/reference-data/gpu-price-catalog'
import type { SelfHostCandidate } from '@/application/reference-data/self-host-candidate'
import {
  benchmarkGroupId,
  type BenchmarkGroupKey,
} from '@/domain/platform/benchmarks/benchmark-group'
import type { GpuPriceEntry } from '@/domain/services/gpu-price-selection'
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

/** 합성 후보 모델이다. beta-bench는 모델 목록의 Beta와 이름이 같지만, 목록 ID를 연결하지 않았다. */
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

/** 스냅숏을 조회하는 가짜 저장소다. 첫 스냅숏이 최신 스냅숏이고, 조회한 스냅숏 ID를 기록한다. */
export class FakeBenchmarkRepository implements BenchmarkRepository {
  private readonly snapshots: readonly BenchmarkSnapshot[]
  readonly requested: string[] = []

  constructor(...snapshots: readonly BenchmarkSnapshot[]) {
    this.snapshots = snapshots.length === 0 ? [syntheticSnapshot()] : snapshots
  }

  async getSnapshot(snapshotId?: string): Promise<BenchmarkSnapshot> {
    return this.require(snapshotId)
  }

  /** 모델 목록 시험이 스냅숏 전체 조회 여부를 확인하므로, getSnapshot을 거치지 않는다. */
  async getSummary(snapshotId?: string): Promise<BenchmarkSummary> {
    return summarizeSnapshot(this.require(snapshotId))
  }

  private require(snapshotId: string | undefined): BenchmarkSnapshot {
    const latest = this.snapshots[0] as BenchmarkSnapshot
    const id = snapshotId ?? latest.snapshotId
    this.requested.push(id)
    const snapshot = this.snapshots.find((item) => item.snapshotId === id)
    if (snapshot === undefined) {
      throw new ApplicationError('BENCHMARK_SNAPSHOT_NOT_FOUND', `벤치마크 스냅숏이 없다: ${id}`)
    }
    return snapshot
  }
}

export class FakeSelfHostCandidateRepository implements SelfHostCandidateRepository {
  constructor(private readonly candidates: readonly SelfHostCandidate[] = syntheticCandidates()) {}

  async listCandidates(): Promise<readonly SelfHostCandidate[]> {
    return this.candidates
  }
}

/** 가격 목록 항목이다. 공개 가격은 온디맨드이고, 출처 주소는 항목 ID로 만든다. */
export function priceEntry(
  id: string,
  hardwareId: string,
  hourlyPerGpu: string,
  gpusPerUnit: string,
  provider: string,
  source: GpuPriceEntry['source'] = 'public_list',
): GpuPriceEntry {
  return {
    id,
    hardwareId,
    provider,
    product: `${provider} ${hardwareId}`,
    ...(source === 'public_list' ? { pricingCondition: 'on_demand' as const } : {}),
    hourlyPerGpu: d(hourlyPerGpu),
    gpusPerUnit: d(gpusPerUnit),
    source,
    sourceRef: `https://prices.example.com/${id}`,
    asOf: '2026-09-29',
  }
}

/**
 * 합성 가격 목록이다. B200은 공개 가격 2건(GPU 1개 $4, 8개 단위 $6)이고, 중앙값은 $4다. H100은 참고 추정가만 있고,
 * A100은 공개 가격 1건이다.
 */
export function syntheticPriceCatalog(
  entries: readonly GpuPriceEntry[] = [
    priceEntry('lambda-b200', 'b200', '4', '1', 'Lambda'),
    priceEntry('cloud-b200-8x', 'b200', '6', '8', 'Cloud'),
    priceEntry('semianalysis-h100', 'h100', '2', '1', 'SemiAnalysis', 'reference_estimate'),
    priceEntry('coreweave-a100', 'a100', '2', '1', 'CoreWeave'),
  ],
): GpuPriceCatalog {
  return { catalogId: 'gpu-prices-2026-09', sourceNote: '합성 가격 목록이다.', entries }
}

export class FakeGpuPriceCatalogRepository implements GpuPriceCatalogRepository {
  constructor(private readonly catalog: GpuPriceCatalog = syntheticPriceCatalog()) {}

  async getCatalog(): Promise<GpuPriceCatalog> {
    return this.catalog
  }
}

const ONE_K = { isl: 1024, osl: 1024 }

/**
 * 하드웨어 비교 시험의 스냅숏이다. 1k/1k에서 alpha-bench는 B200 구성 2개(추측 디코딩 없음 20~60, MTP 25~90)와
 * H100 1개를 FP8로, MI355X 1개를 FP4로 측정했다. 운영점 30에서 B200 MTP는 1,360, 추측 디코딩 없음은 1,000, H100은
 * 400토큰/초다. 8k/1k에서는 alpha-bench의 B200과 omega-bench의 MI355X를 측정했다.
 */
export const comparisonCurves = Object.freeze({
  plainB200: syntheticCurve(ONE_K),
  mtpB200: syntheticCurve({ ...ONE_K, specDecoding: 'mtp', date: '2026-09-18' }, [
    ['25', '1500', 64],
    ['50', '800', 16],
    ['90', '300', 4],
  ]),
  h100: syntheticCurve({ ...ONE_K, hardwareId: 'h100', date: '2026-09-18' }, [
    ['20', '500', 64],
    ['40', '300', 16],
  ]),
})

export function comparisonSnapshot(): BenchmarkSnapshot {
  return syntheticSnapshot({
    curves: [
      comparisonCurves.plainB200,
      comparisonCurves.mtpB200,
      comparisonCurves.h100,
      syntheticCurve({ ...ONE_K, hardwareId: 'mi355x', precision: 'fp4', date: '2026-09-25' }),
      syntheticCurve({}),
      syntheticCurve({
        model: 'omega-bench',
        hardwareId: 'mi355x',
        precision: 'fp4',
        date: '2026-09-25',
      }),
    ],
  })
}
