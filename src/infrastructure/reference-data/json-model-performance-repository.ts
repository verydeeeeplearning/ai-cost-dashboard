import { ApplicationError } from '@/application/errors'
import { z } from 'zod'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import type { ModelPerformanceRepository } from '@/application/ports/model-performance-repository'
import type {
  ModelPerformanceReferenceValues,
  ModelPerformanceSnapshot,
} from '@/application/reference-data/model-performance-snapshot'
import type { VersionedModelPerformanceSnapshot } from '@/application/reference-data/model-performance-v3'
import { Decimal } from '@/domain/value-objects/decimal'
import type { SnapshotLoaders } from './json-benchmark-repository'
import { modelPerformanceSnapshotSchema } from './model-performance-snapshot-schema'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { modelPerformanceContentOf } from '@/application/reference-data/model-performance-content'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { decimalString } from './value-schema'

const optionalDecimal = decimalString.transform(Decimal.parse).nullable().optional()
const aaReferenceValuesSchema = z.object({
  pricing: z
    .object({
      price_1m_input_tokens: optionalDecimal,
      price_1m_output_tokens: optionalDecimal,
      price_1m_cache_hit_tokens: optionalDecimal,
      price_1m_cache_write_tokens: optionalDecimal,
    })
    .nullable()
    .optional(),
  performance: z
    .object({
      median_output_tokens_per_second: optionalDecimal,
      median_time_to_first_token_seconds: optionalDecimal,
      median_time_to_first_answer_token_seconds: optionalDecimal,
      median_end_to_end_response_time_seconds: optionalDecimal,
    })
    .nullable()
    .optional(),
})

function referenceValuesOf(
  sourceKey: string | undefined,
  sourceValues: unknown,
): ModelPerformanceReferenceValues | undefined {
  if (sourceKey !== 'artificial-analysis' || sourceValues === undefined) return undefined
  const parsed = aaReferenceValuesSchema.safeParse(sourceValues)
  if (!parsed.success)
    throw new ApplicationError(
      'REFERENCE_DATA_INVALID',
      'AA 가격·median의 원 단위를 확인해야 합니다.',
    )
  const { pricing, performance } = parsed.data
  return {
    pricing:
      pricing == null
        ? null
        : {
            currency: 'USD',
            unit: 'USD/1M tokens',
            inputTokens: pricing.price_1m_input_tokens ?? null,
            outputTokens: pricing.price_1m_output_tokens ?? null,
            cacheReadTokens: pricing.price_1m_cache_hit_tokens ?? null,
            cacheWriteTokens: pricing.price_1m_cache_write_tokens ?? null,
          },
    performance:
      performance == null
        ? null
        : {
            statistic: 'median',
            outputTokensPerSecond: performance.median_output_tokens_per_second ?? null,
            timeToFirstTokenSeconds: performance.median_time_to_first_token_seconds ?? null,
            timeToFirstAnswerTokenSeconds:
              performance.median_time_to_first_answer_token_seconds ?? null,
            endToEndSeconds: performance.median_end_to_end_response_time_seconds ?? null,
          },
  }
}

/**
 * 저장소에 포함한 모델 성능 스냅숏 JSON을 제공한다. 처음 읽을 때 구조, 점수 범위, 신뢰 구간, 대상 중복을 검사하고,
 * 위반하면 REFERENCE_DATA_INVALID 오류로 거부한다. 파일을 불러오지 못한 요청은 결과를 보관하지 않고 다음 요청에서
 * 다시 불러온다. 불러오기 목록에 없는 스냅숏 ID는 캐시에 넣기 전에 거부한다.
 */
export class JsonModelPerformanceRepository implements ModelPerformanceRepository {
  private readonly snapshots = new Map<string, Promise<VersionedModelPerformanceSnapshot>>()

  constructor(
    private readonly loaders: SnapshotLoaders,
    private readonly latestSnapshotId: string,
  ) {}

  async getSnapshot(snapshotId: string = this.latestSnapshotId): Promise<ModelPerformanceSnapshot> {
    const snapshot = await this.getVersionedSnapshot(snapshotId)
    if (snapshot.schemaVersion === 3)
      throw new ApplicationError(
        'REFERENCE_DATA_INVALID',
        '형식3은 명시적인 버전별 읽기를 사용해야 합니다.',
      )
    return snapshot
  }

  getVersionedSnapshot(
    snapshotId: string = this.latestSnapshotId,
  ): Promise<VersionedModelPerformanceSnapshot> {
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
): Promise<VersionedModelPerformanceSnapshot> {
  let content: unknown
  try {
    content = await load()
  } catch {
    throw new ApplicationError(
      'REFERENCE_DATA_UNAVAILABLE',
      `모델 성능 스냅숏 파일을 불러오지 못했다: ${snapshotId}`,
    )
  }
  return parseModelPerformanceSnapshot(snapshotId, content)
}

/** JSON·DB·HTTP는 같은 형식·ID·정규 내용 해시를 검증한다. */
export async function parseModelPerformanceSnapshot(
  snapshotId: string,
  content: unknown,
): Promise<VersionedModelPerformanceSnapshot> {
  if (
    content !== null &&
    typeof content === 'object' &&
    'schemaVersion' in content &&
    (typeof content.schemaVersion !== 'number' || ![1, 2, 3].includes(content.schemaVersion))
  )
    throw new ApplicationError('REFERENCE_DATA_INVALID', '미지원 모델 성능 형식입니다.', [
      { path: 'schemaVersion', code: 'UNSUPPORTED_SCHEMA_VERSION', message: '지원 버전: 1, 2, 3' },
    ])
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
  if (parsed.data.schemaVersion === 3) {
    if (
      (await new Sha256Hasher().sha256Hex(
        canonicalJson(modelPerformanceContentOf(parsed.data)),
      )) !== parsed.data.contentHash ||
      parsed.data.snapshotId !== snapshotId
    )
      throw new ApplicationError('REFERENCE_DATA_INVALID', '형식3의 ID·정규 내용 해시가 다릅니다.')
    const decimal = (value: string | null) => (value === null ? null : Decimal.parse(value))
    const { reliabilityLimit, ...source } = parsed.data.source
    return deepFreeze({
      schemaVersion: 3 as const,
      snapshotId,
      contentHash: parsed.data.contentHash,
      source: {
        ...source,
        ...(reliabilityLimit === undefined
          ? {}
          : {
              reliabilityLimit:
                reliabilityLimit === null
                  ? null
                  : {
                      ...reliabilityLimit,
                      value: Decimal.parse(reliabilityLimit.value),
                    },
            }),
      },
      metrics: parsed.data.metrics,
      models: parsed.data.models.map((model) => ({
        ...model,
        measurements: model.measurements.map((measurement) => ({
          ...measurement,
          value: decimal(measurement.value),
          low: decimal(measurement.low),
          high: decimal(measurement.high),
          confidence:
            measurement.confidence === null
              ? null
              : { ...measurement.confidence, level: decimal(measurement.confidence.level) },
          conditions: {
            ...measurement.conditions,
            successThreshold: decimal(measurement.conditions.successThreshold),
          },
        })),
      })),
      excluded: parsed.data.excluded,
    })
  }
  const { source, metrics, models, excluded } = parsed.data
  if (
    parsed.data.schemaVersion === 2 &&
    (await new Sha256Hasher().sha256Hex(canonicalJson(modelPerformanceContentOf(parsed.data)))) !==
      parsed.data.contentHash
  )
    throw new ApplicationError('REFERENCE_DATA_INVALID', '모델 성능의 정규 내용 해시가 다르다.')
  if (parsed.data.snapshotId !== snapshotId) {
    throw new ApplicationError(
      'REFERENCE_DATA_INVALID',
      `모델 성능 스냅숏의 ID가 불러오기 목록과 다르다: ${parsed.data.snapshotId}`,
    )
  }
  return deepFreeze({
    ...(parsed.data.schemaVersion === 2
      ? { schemaVersion: 2 as const, contentHash: parsed.data.contentHash }
      : {}),
    snapshotId,
    source: {
      ...(parsed.data.schemaVersion === 2
        ? {
            key: parsed.data.source.key,
            sourceId: parsed.data.source.sourceId,
            scope: parsed.data.source.scope,
            parserVersion: parsed.data.source.parserVersion,
            rawHash: parsed.data.source.rawHash,
          }
        : {}),
      name: source.name,
      title: source.title,
      url: source.url,
      license: source.license,
      licenseUrl: source.licenseUrl,
      citation: source.citation,
      retrievedAt: source.retrievedAt,
    },
    metrics,
    models: models.map((model) => {
      const referenceValues = referenceValuesOf(
        'key' in source ? source.key : undefined,
        'sourceValues' in model ? model.sourceValues : undefined,
      )
      return {
        ...model,
        ...(referenceValues === undefined ? {} : { referenceValues }),
        scores: model.scores.map((score) => ({
          ...('conditions' in score ? { conditions: score.conditions } : {}),
          metric: score.metric,
          value: Decimal.parse(score.value),
          ...(score.low === undefined || score.high === undefined
            ? {}
            : { low: Decimal.parse(score.low), high: Decimal.parse(score.high) }),
        })),
      }
    }),
    excluded,
  })
}
