import { ApplicationError } from '@/application/errors'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import type { BenchmarkRepository } from '@/application/ports/benchmark-repository'
import {
  summarizeSnapshot,
  type BenchmarkSnapshot,
  type BenchmarkSummary,
  type SnapshotCurve,
} from '@/application/reference-data/benchmark-snapshot'
import { DomainError } from '@/domain/errors/domain-error'
import {
  benchmarkGroupId,
  type BenchmarkGroupKey,
} from '@/domain/platform/benchmarks/benchmark-group'
import { Decimal } from '@/domain/value-objects/decimal'
import { createHardwareCatalog } from '@/domain/value-objects/gpu-hardware'
import { createThroughputCurve } from '@/domain/value-objects/throughput-curve'
import {
  benchmarkSnapshotSchema,
  benchmarkSummarySchema,
  type BenchmarkSnapshotDocument,
} from './benchmark-snapshot-schema'

/** 스냅숏 ID별 JSON을 읽는 함수다. 하드웨어 비교 화면이 열릴 때만 JSON을 불러오도록 함수로 받는다. */
export type SnapshotLoaders = Readonly<Record<string, () => Promise<unknown>>>

/**
 * 불러오기 목록에 없는 스냅숏 ID의 JSON을 읽는 함수를 정한다. 발행 릴리스로 만든 스냅숏처럼 ID를 미리 알 수 없는
 * 스냅숏에 사용하고, 다루지 않는 ID이면 undefined를 반환한다.
 */
export type SnapshotResolver = (snapshotId: string) => (() => Promise<unknown>) | undefined

/**
 * 저장소에 포함한 벤치마크 스냅숏 JSON을 제공한다. 처음 읽을 때 구조, 곡선 ID, 곡선 규칙(응답 속도가 높을수록
 * 처리량이 같거나 낮음), 하드웨어 목록을 검사하고, 위반하면, REFERENCE_DATA_INVALID 오류로 거부한다. 파일을 불러오지
 * 못한 요청은 결과를 보관하지 않고 다음 요청에서 다시 불러온다. 또한 불러오기 목록에 없는 스냅숏 ID는 캐시에 넣기 전에
 * 거부하므로, 서버 요청이 보낸 임의의 스냅숏 ID가 캐시를 늘리지 않는다. 요약은 요약 파일이 있으면, 요약 파일만
 * 불러오고, 없으면, 스냅숏을 읽어 만든다.
 */
export class JsonBenchmarkRepository implements BenchmarkRepository {
  private readonly snapshots = new Map<string, Promise<BenchmarkSnapshot>>()
  private readonly summaries = new Map<string, Promise<BenchmarkSummary>>()

  constructor(
    private readonly loaders: SnapshotLoaders,
    private readonly latestSnapshotId: string,
    private readonly summaryLoaders: SnapshotLoaders = {},
    private readonly resolve: SnapshotResolver = () => undefined,
  ) {}

  getSnapshot(snapshotId: string = this.latestSnapshotId): Promise<BenchmarkSnapshot> {
    const load = loaderOf(this.loaders, snapshotId) ?? this.resolve(snapshotId)
    if (load === undefined) {
      return notFound(snapshotId)
    }
    return cachedRead(this.snapshots, snapshotId, () => readSnapshot(snapshotId, load))
  }

  getSummary(snapshotId: string = this.latestSnapshotId): Promise<BenchmarkSummary> {
    if (
      loaderOf(this.loaders, snapshotId) === undefined &&
      this.resolve(snapshotId) === undefined
    ) {
      return notFound(snapshotId)
    }
    return cachedRead(this.summaries, snapshotId, () => {
      const load = loaderOf(this.summaryLoaders, snapshotId)
      return load === undefined
        ? this.getSnapshot(snapshotId).then((snapshot) => deepFreeze(summarizeSnapshot(snapshot)))
        : readSummary(snapshotId, load)
    })
  }
}

function loaderOf(
  loaders: SnapshotLoaders,
  snapshotId: string,
): (() => Promise<unknown>) | undefined {
  return Object.hasOwn(loaders, snapshotId) ? loaders[snapshotId] : undefined
}

function notFound(snapshotId: string): Promise<never> {
  return Promise.reject(
    new ApplicationError('BENCHMARK_SNAPSHOT_NOT_FOUND', `벤치마크 스냅숏이 없다: ${snapshotId}`),
  )
}

/**
 * 읽기 결과를 보관한다. 파일을 불러오지 못한 요청과 찾지 못한 스냅숏은 결과를 삭제해 다음 요청에서 다시 불러온다. 따라서
 * 임의의 스냅숏 ID가 캐시를 늘리지 않는다.
 */
function cachedRead<T>(
  cache: Map<string, Promise<T>>,
  snapshotId: string,
  read: () => Promise<T>,
): Promise<T> {
  const cached = cache.get(snapshotId)
  if (cached !== undefined) {
    return cached
  }
  const reading = read()
  cache.set(snapshotId, reading)
  reading.catch((error: unknown) => {
    if (
      error instanceof ApplicationError &&
      (error.code === 'REFERENCE_DATA_UNAVAILABLE' || error.code === 'BENCHMARK_SNAPSHOT_NOT_FOUND')
    ) {
      cache.delete(snapshotId)
    }
  })
  return reading
}

async function readSummary(
  snapshotId: string,
  load: () => Promise<unknown>,
): Promise<BenchmarkSummary> {
  let content: unknown
  try {
    content = await load()
  } catch {
    throw new ApplicationError(
      'REFERENCE_DATA_UNAVAILABLE',
      `벤치마크 스냅숏 요약 파일을 불러오지 못했다: ${snapshotId}`,
    )
  }
  const parsed = benchmarkSummarySchema.safeParse(content)
  if (!parsed.success) {
    throw invalid(
      '벤치마크 스냅숏 요약 형식이 잘못되었다.',
      parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        code: issue.code,
        message: issue.message,
      })),
    )
  }
  const { contentHash, source, models } = parsed.data
  if (parsed.data.snapshotId !== snapshotId) {
    throw invalid(`벤치마크 스냅숏 요약의 스냅숏 ID가 다르다: ${parsed.data.snapshotId}`)
  }
  return deepFreeze({ snapshotId, contentHash, source, models })
}

async function readSnapshot(
  snapshotId: string,
  load: () => Promise<unknown>,
): Promise<BenchmarkSnapshot> {
  let content: unknown
  try {
    content = await load()
  } catch (error) {
    // 동적 불러오기(SnapshotResolver)가 판단한 '스냅숏 없음'과 조회 장애는 그대로 전달한다.
    if (error instanceof ApplicationError) throw error
    throw new ApplicationError(
      'REFERENCE_DATA_UNAVAILABLE',
      `벤치마크 스냅숏 파일을 불러오지 못했다: ${snapshotId}`,
    )
  }
  const parsed = benchmarkSnapshotSchema.safeParse(content)
  if (!parsed.success) {
    throw invalid(
      '벤치마크 스냅숏 형식이 잘못되었다.',
      parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        code: issue.code,
        message: issue.message,
      })),
    )
  }
  const document = parsed.data
  if (document.snapshotId !== snapshotId) {
    throw invalid(`벤치마크 스냅숏 ID가 다르다: ${document.snapshotId}`)
  }
  try {
    return deepFreeze(toSnapshot(document))
  } catch (error) {
    if (error instanceof DomainError) {
      throw invalid(error.message)
    }
    throw error
  }
}

function toSnapshot(document: BenchmarkSnapshotDocument): BenchmarkSnapshot {
  const catalog = createHardwareCatalog(
    document.hardware.map((item) => ({
      id: item.id,
      vendor: item.vendor,
      name: item.name,
      memoryGb: Decimal.parse(item.memoryGb),
      rentalUnits: item.rentalUnits.map(Decimal.parse),
    })),
  )
  const models = new Set(document.models.map(({ key }) => key))
  return {
    snapshotId: document.snapshotId,
    contentHash: document.contentHash,
    source: document.source,
    models: document.models,
    hardware: document.hardware.map((item) => {
      const hardware = catalog.require(item.id)
      const cost = item.referenceCostPerHour
      return {
        ...hardware,
        ...(cost === undefined
          ? {}
          : {
              referenceCostPerHour: {
                owning: Decimal.parse(cost.owning),
                rental: Decimal.parse(cost.rental),
              },
            }),
      }
    }),
    scenarios: document.scenarios,
    curves: document.curves.map((curve) => {
      if (!models.has(curve.model)) {
        throw invalid(`스냅숏 모델 목록에 없는 곡선이다: ${curve.id}`)
      }
      if (catalog.find(curve.hardwareId)?.id !== curve.hardwareId) {
        throw invalid(`하드웨어 목록에 없는 곡선이다: ${curve.id}`)
      }
      return toCurve(curve)
    }),
    excluded: document.excluded,
  }
}

function toCurve(curve: BenchmarkSnapshotDocument['curves'][number]): SnapshotCurve {
  const key: BenchmarkGroupKey = {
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
  }
  if (benchmarkGroupId(key) !== curve.id) {
    throw invalid(`곡선 ID가 곡선 조건과 다르다: ${curve.id}`)
  }
  const points = curve.points.map(([interactivity, throughput, concurrency, runUrl]) => {
    const pointRunUrl = runUrl ?? curve.runUrl
    return {
      interactivity: Decimal.parse(interactivity),
      throughput: Decimal.parse(throughput),
      concurrency,
      ...(pointRunUrl === undefined ? {} : { runUrl: pointRunUrl }),
    }
  })
  // 곡선 규칙(정렬, 응답 속도 중복 없음, 처리량 비증가)을 도메인 규칙으로 검사한다.
  createThroughputCurve(points)
  return {
    id: curve.id,
    key,
    ...(curve.image === undefined ? {} : { image: curve.image }),
    ...(curve.runUrl === undefined ? {} : { runUrl: curve.runUrl }),
    ...(curve.revisionId === undefined ? {} : { revisionId: curve.revisionId }),
    points,
    dominatedCount: curve.dominatedCount,
    reducedCount: curve.reducedCount,
  }
}

function invalid(
  message: string,
  issues: ConstructorParameters<typeof ApplicationError>[2] = [],
): ApplicationError {
  return new ApplicationError('REFERENCE_DATA_INVALID', message, issues)
}
