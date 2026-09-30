import { ApplicationError } from '@/application/errors'
import type { BenchmarkRepository } from '@/application/ports/benchmark-repository'
import type { Hasher } from '@/application/ports/hasher'
import type { PublishedBenchmarkReader } from '@/application/platform/ports/published-benchmarks'
import type {
  BenchmarkSnapshot,
  BenchmarkSummary,
} from '@/application/reference-data/benchmark-snapshot'
import type { ThroughputRevision } from '@/domain/platform/benchmarks/throughput-revision'
import {
  benchmarkSnapshotSchema,
  type BenchmarkSnapshotDocument,
} from './benchmark-snapshot-schema'
import {
  createBundledBenchmarkRepository,
  LATEST_BENCHMARK_SNAPSHOT_ID,
  loadLatestBundledSnapshotDocument,
} from './bundled-benchmarks'
import type { JsonBenchmarkRepository } from './json-benchmark-repository'

/** 발행 릴리스로 만든 스냅숏 ID의 접두어다. 번들 스냅숏 ID(inferencex-날짜)와 겹치지 않는다. */
export const RELEASE_SNAPSHOT_PREFIX = 'release-'

/** 스냅숏 ID 규칙이다. 스냅숏 JSON 스키마와 시나리오 입력(64자)의 규칙을 함께 충족해야 한다. */
const SNAPSHOT_ID = /^[a-z0-9][a-z0-9-]*$/
const MAX_SNAPSHOT_ID_LENGTH = 64
/** 릴리스 곡선을 읽는 페이지 크기다. */
const PAGE_SIZE = 500

/** 공개 릴리스의 스냅숏 ID다. 스냅숏 ID 규칙을 충족하지 못하는 릴리스 ID이면 null이다. */
export function releaseSnapshotIdOf(releaseId: string): string | null {
  const snapshotId = `${RELEASE_SNAPSHOT_PREFIX}${releaseId}`
  return SNAPSHOT_ID.test(releaseId) && snapshotId.length <= MAX_SNAPSHOT_ID_LENGTH
    ? snapshotId
    : null
}

/** 릴리스 스냅숏 ID의 릴리스 ID다. 번들 스냅숏 ID이면 null이다. */
export function releaseIdOfSnapshot(snapshotId: string): string | null {
  if (!snapshotId.startsWith(RELEASE_SNAPSHOT_PREFIX)) return null
  const releaseId = snapshotId.slice(RELEASE_SNAPSHOT_PREFIX.length)
  return releaseSnapshotIdOf(releaseId) === snapshotId ? releaseId : null
}

export interface ReleaseCurves {
  readonly releaseId: string
  /** 릴리스의 발행 시각(ISO 8601)이다. 스냅숏의 조회일로 사용한다. */
  readonly publishedAt: string
  readonly curves: readonly ThroughputRevision[]
}

type DocumentCurve = BenchmarkSnapshotDocument['curves'][number]

function documentCurve(curve: ThroughputRevision): DocumentCurve {
  return {
    id: curve.curveId,
    model: curve.model,
    hardwareId: curve.hardwareId,
    framework: curve.framework,
    precision: curve.precision,
    specDecoding: curve.specDecoding,
    disaggregated: curve.disaggregated,
    benchmarkType: curve.benchmarkType,
    isl: curve.isl,
    osl: curve.osl,
    date: curve.date,
    ...(curve.image === undefined ? {} : { image: curve.image }),
    ...(curve.runUrl === undefined ? {} : { runUrl: curve.runUrl }),
    revisionId: curve.id,
    dominatedCount: curve.dominatedCount,
    reducedCount: curve.reducedCount,
    // 측정점의 실행 주소는 곡선의 대표 실행 주소와 다를 때만 기록한다(번들 스냅숏과 같은 규칙).
    points: curve.points.map(({ interactivity, throughput, concurrency, runUrl }) =>
      runUrl === undefined || runUrl === curve.runUrl
        ? [interactivity, throughput, concurrency]
        : [interactivity, throughput, concurrency, runUrl],
    ),
  }
}

/**
 * 공개 릴리스의 성능 곡선을 번들 스냅숏과 같은 JSON 형식으로 만든다(2C 5-7). 모델, 하드웨어, 측정 시나리오, 출처
 * 이름은 번들 최신 스냅숏(base)을 사용하고, 모델·하드웨어 목록에 없는 곡선은 제외 사유로 기록한다. 곡선은 곡선 ID
 * 순서이고, 내용 해시는 해시를 제외한 JSON의 SHA-256이므로, 같은 릴리스는 항상 같은 해시를 만든다. 사용할 곡선이
 * 없으면 null이다.
 */
export async function releaseBenchmarkDocument(
  release: ReleaseCurves,
  base: BenchmarkSnapshotDocument,
  hasher: Hasher,
): Promise<BenchmarkSnapshotDocument | null> {
  const snapshotId = releaseSnapshotIdOf(release.releaseId)
  if (snapshotId === null) return null
  const models = new Set(base.models.map(({ key }) => key))
  const hardware = new Set(base.hardware.map(({ id }) => id))
  const excluded = new Map<string, { model: string; reason: string; count: number }>()
  const curves = [...release.curves]
    .sort((left, right) =>
      left.curveId < right.curveId ? -1 : left.curveId > right.curveId ? 1 : 0,
    )
    .flatMap((curve) => {
      const reason = !models.has(curve.model)
        ? 'MODEL_NOT_IN_CATALOG'
        : !hardware.has(curve.hardwareId)
          ? 'HARDWARE_NOT_IN_CATALOG'
          : null
      if (reason === null) return [documentCurve(curve)]
      const key = `${curve.model}\u0000${reason}`
      const item = excluded.get(key) ?? { model: curve.model, reason, count: 0 }
      excluded.set(key, { ...item, count: item.count + 1 })
      return []
    })
  if (curves.length === 0) return null
  const body = {
    source: {
      name: base.source.name,
      apiBaseUrl: base.source.apiBaseUrl,
      apiVersion: base.source.apiVersion,
      retrievedAt: release.publishedAt.slice(0, 10),
      requests: [],
    },
    models: base.models,
    hardware: base.hardware,
    scenarios: base.scenarios,
    curves,
    excluded: [...excluded.values()],
  }
  const contentHash = await hasher.sha256Hex(JSON.stringify({ snapshotId, ...body }))
  return { schemaVersion: 1, snapshotId, contentHash, ...body }
}

export interface ReleaseBenchmarkDependencies {
  readonly reader: PublishedBenchmarkReader
  readonly hasher: Hasher
  /** 모델·하드웨어·측정 시나리오의 기준 스냅숏 JSON이다. 기본값은 번들 최신 스냅숏이다. */
  readonly loadBase?: () => Promise<unknown>
}

/**
 * 번들 스냅숏과 공개 발행 릴리스의 성능 곡선을 함께 제공하는 서버 저장소다(2C 5-7). 번들 스냅숏 ID는 형식 4
 * 시나리오가 고정한 스냅숏과 내용 해시를 그대로 반환하고, 릴리스 스냅숏 ID(release-<릴리스 ID>)는 DB의 발행 곡선으로
 * 만든다. 발행 릴리스는 바뀌지 않으므로, 같은 릴리스 스냅숏은 새 수집 뒤에도 같은 곡선과 해시를 반환한다. 최신
 * 스냅숏은 곡선이 있는 공개 현재 버전이고, 곡선이 없으면 번들 최신 스냅숏이다.
 */
export class ReleaseBenchmarkRepository implements BenchmarkRepository {
  private readonly inner: JsonBenchmarkRepository
  /** 사용할 곡선이 없는 릴리스 스냅숏이다. 발행 릴리스는 바뀌지 않으므로 다시 조회하지 않는다. */
  private readonly empty = new Set<string>()
  private base: Promise<BenchmarkSnapshotDocument> | null = null

  constructor(private readonly dependencies: ReleaseBenchmarkDependencies) {
    this.inner = createBundledBenchmarkRepository((snapshotId) =>
      releaseIdOfSnapshot(snapshotId) === null ? undefined : () => this.requireDocument(snapshotId),
    )
  }

  async getSnapshot(snapshotId?: string): Promise<BenchmarkSnapshot> {
    return this.inner.getSnapshot(snapshotId ?? (await this.latestSnapshotId()))
  }

  async getSummary(snapshotId?: string): Promise<BenchmarkSummary> {
    return this.inner.getSummary(snapshotId ?? (await this.latestSnapshotId()))
  }

  /** 새 견적이 사용하는 최신 스냅숏 ID다. 현재 자료 묶음(A2)이 이 ID를 반환한다. */
  async latestSnapshotId(): Promise<string> {
    const current = await this.dependencies.reader.currentPublicReleaseId()
    const snapshotId = current === null ? null : releaseSnapshotIdOf(current)
    if (snapshotId === null || this.empty.has(snapshotId)) return LATEST_BENCHMARK_SNAPSHOT_ID
    try {
      await this.inner.getSnapshot(snapshotId)
      return snapshotId
    } catch (error) {
      if (error instanceof ApplicationError && error.code === 'BENCHMARK_SNAPSHOT_NOT_FOUND')
        return LATEST_BENCHMARK_SNAPSHOT_ID
      throw error
    }
  }

  /** 릴리스 스냅숏의 JSON 원문이다(K4). 번들 스냅숏 ID, 없는 릴리스, 곡선이 없는 릴리스는 null이다. */
  async document(snapshotId: string): Promise<BenchmarkSnapshotDocument | null> {
    const releaseId = releaseIdOfSnapshot(snapshotId)
    if (releaseId === null || this.empty.has(snapshotId)) return null
    const curves: ThroughputRevision[] = []
    let cursor: string | undefined
    let publishedAt = ''
    do {
      const page = await this.dependencies.reader.listReleaseCurves(releaseId, {
        limit: PAGE_SIZE,
        ...(cursor === undefined ? {} : { cursor }),
      })
      if (page === null) return null
      curves.push(...page.items)
      publishedAt = page.publishedAt
      cursor = page.nextCursor ?? undefined
    } while (cursor !== undefined)
    const document = await releaseBenchmarkDocument(
      { releaseId, publishedAt, curves },
      await this.baseDocument(),
      this.dependencies.hasher,
    )
    if (document === null) this.empty.add(snapshotId)
    return document
  }

  private async requireDocument(snapshotId: string): Promise<BenchmarkSnapshotDocument> {
    const document = await this.document(snapshotId)
    if (document === null)
      throw new ApplicationError(
        'BENCHMARK_SNAPSHOT_NOT_FOUND',
        `벤치마크 스냅숏이 없다: ${snapshotId}`,
      )
    return document
  }

  private baseDocument(): Promise<BenchmarkSnapshotDocument> {
    const load = this.dependencies.loadBase ?? loadLatestBundledSnapshotDocument
    this.base ??= load().then((content) => benchmarkSnapshotSchema.parse(content))
    this.base.catch(() => {
      this.base = null
    })
    return this.base
  }
}
