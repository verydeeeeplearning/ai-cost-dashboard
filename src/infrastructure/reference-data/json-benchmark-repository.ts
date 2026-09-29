import { ApplicationError } from '@/application/errors'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import type { BenchmarkRepository } from '@/application/ports/benchmark-repository'
import type {
  BenchmarkSnapshot,
  SnapshotCurve,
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
  type BenchmarkSnapshotDocument,
} from './benchmark-snapshot-schema'

/** 스냅숏 ID별 JSON을 읽는 함수다. 하드웨어 비교 화면이 열릴 때만 JSON을 불러오도록 함수로 받는다. */
export type SnapshotLoaders = Readonly<Record<string, () => Promise<unknown>>>

/**
 * 저장소에 포함한 벤치마크 스냅숏 JSON을 제공한다. 처음 읽을 때 구조, 곡선 ID, 곡선 규칙(응답 속도가 높을수록
 * 처리량이 같거나 낮음), 하드웨어 목록을 검사하고, 위반하면 REFERENCE_DATA_INVALID 오류로 거부한다. 파일을 불러오지
 * 못한 요청은 결과를 보관하지 않고 다음 요청에서 다시 불러온다.
 */
export class JsonBenchmarkRepository implements BenchmarkRepository {
  private readonly snapshots = new Map<string, Promise<BenchmarkSnapshot>>()

  constructor(
    private readonly loaders: SnapshotLoaders,
    private readonly latestSnapshotId: string,
  ) {}

  getSnapshot(snapshotId: string = this.latestSnapshotId): Promise<BenchmarkSnapshot> {
    const cached = this.snapshots.get(snapshotId)
    if (cached !== undefined) {
      return cached
    }
    const load = Object.hasOwn(this.loaders, snapshotId) ? this.loaders[snapshotId] : undefined
    if (load === undefined) {
      return Promise.reject(
        new ApplicationError(
          'BENCHMARK_SNAPSHOT_NOT_FOUND',
          `벤치마크 스냅숏이 없다: ${snapshotId}`,
        ),
      )
    }
    const reading = readSnapshot(snapshotId, load)
    this.snapshots.set(snapshotId, reading)
    reading.catch((error: unknown) => {
      if (error instanceof ApplicationError && error.code === 'REFERENCE_DATA_UNAVAILABLE') {
        this.snapshots.delete(snapshotId)
      }
    })
    return reading
  }
}

async function readSnapshot(
  snapshotId: string,
  load: () => Promise<unknown>,
): Promise<BenchmarkSnapshot> {
  let content: unknown
  try {
    content = await load()
  } catch {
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
