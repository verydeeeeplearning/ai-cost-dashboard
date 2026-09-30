import { ApplicationError } from '@/application/errors'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import type { ModelPerformanceRepository } from '@/application/ports/model-performance-repository'
import type { ModelPerformanceSnapshot } from '@/application/reference-data/model-performance-snapshot'
import { Decimal } from '@/domain/value-objects/decimal'
import type { SnapshotLoaders } from './json-benchmark-repository'
import { modelPerformanceSnapshotSchema } from './model-performance-snapshot-schema'

/**
 * 저장소에 포함한 모델 성능 스냅숏 JSON을 제공한다. 처음 읽을 때 구조, 점수 범위, 신뢰 구간, 대상 중복을 검사하고,
 * 위반하면 REFERENCE_DATA_INVALID 오류로 거부한다. 파일을 불러오지 못한 요청은 결과를 보관하지 않고 다음 요청에서
 * 다시 불러온다. 불러오기 목록에 없는 스냅숏 ID는 캐시에 넣기 전에 거부한다.
 */
export class JsonModelPerformanceRepository implements ModelPerformanceRepository {
  private readonly snapshots = new Map<string, Promise<ModelPerformanceSnapshot>>()

  constructor(
    private readonly loaders: SnapshotLoaders,
    private readonly latestSnapshotId: string,
  ) {}

  getSnapshot(snapshotId: string = this.latestSnapshotId): Promise<ModelPerformanceSnapshot> {
    const load = Object.hasOwn(this.loaders, snapshotId) ? this.loaders[snapshotId] : undefined
    if (load === undefined) {
      return Promise.reject(
        new ApplicationError(
          'MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND',
          `모델 성능 스냅숏이 없다: ${snapshotId}`,
        ),
      )
    }
    const cached = this.snapshots.get(snapshotId)
    if (cached !== undefined) {
      return cached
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
): Promise<ModelPerformanceSnapshot> {
  let content: unknown
  try {
    content = await load()
  } catch {
    throw new ApplicationError(
      'REFERENCE_DATA_UNAVAILABLE',
      `모델 성능 스냅숏 파일을 불러오지 못했다: ${snapshotId}`,
    )
  }
  const parsed = modelPerformanceSnapshotSchema.safeParse(content)
  if (!parsed.success) {
    throw new ApplicationError(
      'REFERENCE_DATA_INVALID',
      '모델 성능 스냅숏 형식이 잘못되었다.',
      parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        code: issue.code,
        message: issue.message,
      })),
    )
  }
  const { source, metrics, models, excluded } = parsed.data
  if (parsed.data.snapshotId !== snapshotId) {
    throw new ApplicationError(
      'REFERENCE_DATA_INVALID',
      `모델 성능 스냅숏의 ID가 불러오기 목록과 다르다: ${parsed.data.snapshotId}`,
    )
  }
  return deepFreeze({
    snapshotId,
    source: {
      name: source.name,
      title: source.title,
      url: source.url,
      license: source.license,
      licenseUrl: source.licenseUrl,
      citation: source.citation,
      retrievedAt: source.retrievedAt,
    },
    metrics,
    models: models.map((model) => ({
      ...model,
      scores: model.scores.map(({ metric, value, low, high }) => ({
        metric,
        value: Decimal.parse(value),
        ...(low === undefined || high === undefined
          ? {}
          : { low: Decimal.parse(low), high: Decimal.parse(high) }),
      })),
    })),
    excluded,
  })
}
