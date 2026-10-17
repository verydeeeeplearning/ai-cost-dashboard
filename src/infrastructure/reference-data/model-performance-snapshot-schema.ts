import { z } from 'zod'
import {
  MODEL_PERFORMANCE_METRIC_IDS,
  EPOCH_MODEL_PERFORMANCE_METRIC_IDS,
  subjectKey,
} from '@/application/reference-data/model-performance-snapshot'
import { Decimal } from '@/domain/value-objects/decimal'
import { calendarDate, decimalString, identifier, text } from './value-schema'
import { modelPerformanceSubjectV3Key } from '@/application/reference-data/model-performance-v3'

// 모델 성능 스냅숏 JSON(model-benchmarks/<조회일>-epoch.json)과 모델 대응표(model-mapping.json)의 스키마다.

const metricId = z.enum(EPOCH_MODEL_PERFORMANCE_METRIC_IDS)
const subjectSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('catalog'), catalogModelId: identifier }),
  z.object({ kind: z.literal('self_host_candidate'), benchmarkModelKey: text }),
])

const scoreSchema = z
  .object({
    metric: z.enum(MODEL_PERFORMANCE_METRIC_IDS),
    value: decimalString,
    low: decimalString.optional(),
    high: decimalString.optional(),
  })
  .superRefine((score, context) => {
    if ((score.low === undefined) !== (score.high === undefined)) {
      context.addIssue({ code: 'custom', message: '신뢰 구간은 하한과 상한을 함께 기록해야 한다' })
      return
    }
    if (score.low === undefined || score.high === undefined) return
    const value = Decimal.parse(score.value)
    if (
      Decimal.parse(score.low).compare(value) > 0 ||
      value.compare(Decimal.parse(score.high)) > 0
    ) {
      context.addIssue({ code: 'custom', message: '값이 신뢰 구간 안에 있어야 한다' })
    }
  })

const modelSchema = z.object({
  subject: subjectSchema,
  sourceModel: text,
  organization: z.string(),
  accessibility: z.string(),
  releaseDate: calendarDate,
  scores: z.array(scoreSchema.safeExtend({ metric: metricId })).min(1),
})

export const legacyModelPerformanceSnapshotSchema = z
  .object({
    schemaVersion: z.literal(1),
    snapshotId: z.string().regex(/^epoch-\d{4}-\d{2}-\d{2}$/),
    source: z.object({
      name: text,
      title: text,
      url: z.url(),
      license: text,
      licenseUrl: z.url(),
      citation: text,
      retrievedAt: calendarDate,
      request: z.object({
        url: z.url(),
        status: z.number().int(),
        bytes: z.number().int().positive(),
        retrievedAt: z.iso.datetime(),
        sha256: z.string().regex(/^[0-9a-f]{64}$/),
        rows: z.object({
          eci: z.number().int().nonnegative(),
          benchmarks: z.number().int().nonnegative(),
        }),
      }),
    }),
    metrics: z
      .array(z.object({ id: metricId, name: text, kind: z.enum(['index', 'accuracy']) }))
      .min(1),
    models: z.array(modelSchema),
    excluded: z.array(
      z.object({
        subject: subjectSchema,
        reason: z.enum(['not_mapped', 'source_missing']),
        note: z.string().optional(),
      }),
    ),
  })
  .superRefine((snapshot, context) => {
    if (snapshot.snapshotId !== `epoch-${snapshot.source.retrievedAt}`) {
      context.addIssue({
        code: 'custom',
        path: ['snapshotId'],
        message: '스냅숏 ID는 epoch-<조회일>이어야 한다',
      })
    }
    const kinds = new Map(snapshot.metrics.map(({ id, kind }) => [id, kind]))
    if (kinds.size !== snapshot.metrics.length) {
      context.addIssue({ code: 'custom', path: ['metrics'], message: '지표 ID가 중복된다' })
    }
    const subjects = new Set<string>()
    for (const [index, model] of snapshot.models.entries()) {
      const key = subjectKey(model.subject)
      if (subjects.has(key)) {
        context.addIssue({
          code: 'custom',
          path: ['models', index],
          message: `대상이 중복된다: ${key}`,
        })
      }
      subjects.add(key)
      const seen = new Set<string>()
      for (const [scoreIndex, score] of model.scores.entries()) {
        const path = ['models', index, 'scores', scoreIndex]
        const kind = kinds.get(score.metric)
        if (kind === undefined || seen.has(score.metric)) {
          context.addIssue({
            code: 'custom',
            path,
            message: `정의하지 않았거나 중복된 지표다: ${score.metric}`,
          })
        }
        seen.add(score.metric)
        if (kind === 'accuracy' && Decimal.parse(score.value).compare(Decimal.ONE) > 0) {
          context.addIssue({ code: 'custom', path, message: '정답률은 1 이하여야 한다' })
        }
      }
    }
  })

export type LegacyModelPerformanceSnapshotDocument = z.output<
  typeof legacyModelPerformanceSnapshotSchema
>

const scopeSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('public') }),
  z.strictObject({ kind: z.literal('organization'), organizationId: z.uuid() }),
])
const hashSchema = z.string().regex(/^[0-9a-f]{64}$/)
const versionedModelSchema = modelSchema.extend({
  releaseDate: calendarDate.nullable(),
  modelRevisionId: z.uuid(),
  modelAliasId: z.uuid(),
  sourceValues: z.record(z.string(), z.unknown()).optional(),
  providerModelId: text,
  channel: text,
  region: text.nullable(),
  scores: z
    .array(
      scoreSchema.extend({
        conditions: z.record(z.string(), z.string()),
      }),
    )
    .min(1),
})
export const modelPerformanceContentSchema = z.strictObject({
  schemaVersion: z.literal(2),
  source: legacyModelPerformanceSnapshotSchema.shape.source
    .omit({ retrievedAt: true, request: true })
    .extend({
      key: text.regex(/^[a-z0-9-]+$/),
      sourceId: z.uuid(),
      scope: scopeSchema,
      parserVersion: text,
      rawHash: hashSchema,
      rawPageHashes: z
        .array(z.strictObject({ pageIndex: z.number().int().nonnegative(), rawHash: hashSchema }))
        .min(1)
        .optional(),
    }),
  metrics: z
    .array(
      legacyModelPerformanceSnapshotSchema.shape.metrics.element.extend({
        id: z.enum(MODEL_PERFORMANCE_METRIC_IDS),
      }),
    )
    .min(1),
  models: z.array(versionedModelSchema),
  excluded: legacyModelPerformanceSnapshotSchema.shape.excluded,
  sourceExclusions: z.array(
    z.strictObject({
      providerModelId: text,
      reason: z.enum(['not_mapped', 'source_missing', 'metrics_missing']),
      note: z.string().optional(),
    }),
  ),
})

export const versionedModelPerformanceSnapshotSchema = modelPerformanceContentSchema
  .extend({
    snapshotId: text.regex(/^mperf-[a-z0-9-]+-[0-9a-f]{64}$/),
    contentHash: hashSchema,
    source: modelPerformanceContentSchema.shape.source.extend({
      retrievedAt: calendarDate,
      request: legacyModelPerformanceSnapshotSchema.shape.source.shape.request,
    }),
  })
  .superRefine((snapshot, context) => {
    if (snapshot.snapshotId !== `mperf-${snapshot.source.key}-${snapshot.contentHash}`)
      context.addIssue({
        code: 'custom',
        path: ['snapshotId'],
        message: '출처·내용 해시와 스냅숏 ID가 다르다',
      })
    if (snapshot.source.request.sha256 !== snapshot.source.rawHash)
      context.addIssue({
        code: 'custom',
        path: ['source'],
        message: '원문 요청 해시와 고정 근거 해시가 다르다',
      })
    const kinds = new Map(snapshot.metrics.map(({ id, kind }) => [id, kind]))
    if (kinds.size !== snapshot.metrics.length)
      context.addIssue({ code: 'custom', path: ['metrics'], message: '지표 ID가 중복된다' })
    const subjects = new Set<string>()
    for (const [index, model] of snapshot.models.entries()) {
      const key = subjectKey(model.subject)
      if (subjects.has(key))
        context.addIssue({
          code: 'custom',
          path: ['models', index],
          message: '모델 대상이 중복된다',
        })
      subjects.add(key)
      const metrics = new Set<string>()
      for (const [position, score] of model.scores.entries()) {
        const kind = kinds.get(score.metric)
        if (
          kind === undefined ||
          metrics.has(score.metric) ||
          (kind === 'accuracy' &&
            [score.value, score.high ?? score.value].some(
              (value) => Decimal.parse(value).compare(Decimal.ONE) > 0,
            ))
        )
          context.addIssue({
            code: 'custom',
            path: ['models', index, 'scores', position],
            message: '지표 정의·중복·점수 범위를 확인해야 한다',
          })
        metrics.add(score.metric)
      }
    }
  })
const nullableDecimal = decimalString.nullable()
const boundedName = z.string().trim().min(1).max(160)
const ratio = decimalString.refine((value) => Decimal.parse(value).compare(Decimal.ONE) <= 0)
const subjectV3Schema = z.discriminatedUnion('kind', [
  subjectSchema.options[0],
  subjectSchema.options[1],
  z.strictObject({ kind: z.literal('source_model'), sourceModelKey: z.string().min(1).max(300) }),
])
const v3MeasurementSchema = z.strictObject({
  metric: boundedName,
  value: nullableDecimal,
  low: nullableDecimal,
  high: nullableDecimal,
  confidence: z
    .strictObject({
      level: ratio
        .refine(
          (value) =>
            Decimal.parse(value).compare(Decimal.ZERO) > 0 &&
            Decimal.parse(value).compare(Decimal.ONE) < 0,
        )
        .nullable(),
      method: boundedName.nullable(),
      sourceRef: z.string().min(1).max(2000).nullable(),
    })
    .nullable(),
  conditions: z.strictObject({
    successThreshold: ratio.nullable(),
    suiteVersion: boundedName.nullable(),
    scaffolds: z.array(boundedName.nullable()).max(32),
    inferenceConditions: z
      .record(boundedName, z.string().max(2000))
      .refine((value) => Object.keys(value).length <= 32),
  }),
  derivation: z.enum(['fitted_estimate', 'extrapolated', 'unknown']),
  evaluatedAt: z.iso.datetime().nullable(),
})
export const modelPerformanceV3SnapshotSchema = z
  .strictObject({
    schemaVersion: z.literal(3),
    snapshotId: text.regex(/^mperf-[a-z0-9-]+-[0-9a-f]{64}$/),
    contentHash: hashSchema,
    source: versionedModelPerformanceSnapshotSchema.shape.source
      .omit({ request: true })
      .extend({
        request: z.strictObject({
          url: z.url(),
          status: z.number().int(),
          bytes: z.number().int().positive(),
          retrievedAt: z.iso.datetime(),
          sha256: hashSchema,
          rows: z
            .record(boundedName, z.number().int().nonnegative())
            .refine((value) => Object.keys(value).length <= 32),
        }),
        kind: z.enum(['synthetic_fixture', 'public_reference']),
        referenceRights: z.enum(['unconfirmed', 'public_reference']),
        lastActiveUpdate: calendarDate.nullable().optional(),
        reliabilityLimit: z
          .strictObject({
            value: decimalString,
            unit: boundedName,
            reason: z.string().min(1).max(2000),
          })
          .nullable()
          .optional(),
      })
      .strict(),
    metrics: z
      .array(
        z.strictObject({
          id: boundedName,
          name: boundedName,
          kind: z.enum(['index', 'accuracy', 'score', 'duration']),
          unit: boundedName,
          family: z.enum(['model_quality', 'inference_performance', 'external_time_horizon']),
          basis: z.enum(['source_score', 'inference_latency', 'human_task_length']),
        }),
      )
      .min(1)
      .max(32),
    models: z
      .array(
        z.strictObject({
          subject: subjectV3Schema,
          sourceModel: text,
          organization: z.string().nullable(),
          accessibility: z.string().nullable(),
          releaseDate: z
            .union([calendarDate, z.iso.datetime({ offset: true, local: true })])
            .nullable(),
          measurements: z.array(v3MeasurementSchema).max(32),
        }),
      )
      .max(10000),
    excluded: legacyModelPerformanceSnapshotSchema.shape.excluded,
    sourceExclusions: modelPerformanceContentSchema.shape.sourceExclusions,
  })
  .superRefine((snapshot, context) => {
    const issue = (path: (string | number)[], message: string) =>
      context.addIssue({ code: 'custom', path, message })
    if (
      snapshot.snapshotId !== `mperf-${snapshot.source.key}-${snapshot.contentHash}` ||
      snapshot.source.request.sha256 !== snapshot.source.rawHash
    )
      issue(['source'], '출처·고정 원문·정규 내용과 식별자가 다릅니다.')
    const metrics = new Map(snapshot.metrics.map((metric) => [metric.id, metric]))
    if (metrics.size !== snapshot.metrics.length) issue(['metrics'], '지표 ID가 중복됩니다.')
    for (const [i, metric] of snapshot.metrics.entries()) {
      if (
        (metric.kind === 'accuracy' && metric.unit !== 'ratio') ||
        (metric.kind === 'duration' && !['min', 'seconds', 'hours'].includes(metric.unit)) ||
        (metric.basis === 'source_score' &&
          (metric.family !== 'model_quality' || metric.kind === 'duration')) ||
        (metric.basis === 'inference_latency' &&
          (metric.family !== 'inference_performance' || metric.kind !== 'duration')) ||
        (metric.basis === 'human_task_length' &&
          (metric.family !== 'external_time_horizon' || metric.kind !== 'duration')) ||
        (metric.family === 'external_time_horizon' && metric.basis !== 'human_task_length')
      )
        issue(['metrics', i], '지표 단위·의미가 일치하지 않습니다.')
    }
    const subjects = new Set<string>()
    for (const [i, model] of snapshot.models.entries()) {
      const key = modelPerformanceSubjectV3Key(snapshot.source.sourceId, model.subject)
      if (subjects.has(key)) issue(['models', i], '모델 대상이 중복됩니다.')
      subjects.add(key)
      const seen = new Set<string>()
      for (const [j, measurement] of model.measurements.entries()) {
        const path = ['models', i, 'measurements', j],
          metric = metrics.get(measurement.metric)
        if (!metric || seen.has(measurement.metric))
          issue(path, '출처가 선언하지 않았거나 중복된 지표입니다.')
        seen.add(measurement.metric)
        if (
          (measurement.low === null) !== (measurement.high === null) ||
          (measurement.value === null && (measurement.low !== null || measurement.high !== null)) ||
          (measurement.low !== null &&
            measurement.high !== null &&
            measurement.value !== null &&
            (Decimal.parse(measurement.low).compare(Decimal.parse(measurement.value)) > 0 ||
              Decimal.parse(measurement.value).compare(Decimal.parse(measurement.high)) > 0))
        )
          issue(path, '값과 신뢰 구간의 경계가 다릅니다.')
        if (
          metric?.kind === 'accuracy' &&
          [measurement.value, measurement.low, measurement.high].some(
            (value) => value !== null && Decimal.parse(value).compare(Decimal.ONE) > 0,
          )
        )
          issue(path, '정답률은 0~1 범위입니다.')
        if (
          metric?.family === 'external_time_horizon' &&
          measurement.conditions.successThreshold === null
        )
          issue(path, '시간 지평에는 별도의 성공 기준이 필요합니다.')
      }
    }
  })

export const modelPerformanceSnapshotSchema = z.discriminatedUnion('schemaVersion', [
  legacyModelPerformanceSnapshotSchema,
  versionedModelPerformanceSnapshotSchema,
  modelPerformanceV3SnapshotSchema,
])
export type ModelPerformanceSnapshotDocument = z.output<typeof modelPerformanceSnapshotSchema>
export type ModelPerformanceContentDocument = z.output<typeof modelPerformanceContentSchema>
export type VersionedModelPerformanceSnapshotDocument = z.output<
  typeof versionedModelPerformanceSnapshotSchema
>

/** 새 파일 생성에 사용하는 고정 대응 입력이다. 실제 발행은 DB의 승인·범위를 다시 검사해야 한다. */
export const versionedEpochMappingSchema = z.strictObject({
  schemaVersion: z.literal(2),
  sourceId: z.uuid(),
  scope: scopeSchema,
  parserVersion: text,
  mappings: z.array(
    z.strictObject({
      sourceId: z.uuid(),
      providerModelId: text,
      channel: text,
      region: text.nullable(),
      modelId: identifier,
      modelRevisionId: z.uuid(),
      aliasId: z.uuid(),
    }),
  ),
})

const catalogMappingSchema = z
  .object({
    catalogModelId: identifier,
    epochModel: text.nullable(),
    /** 내부 교차 확인에만 사용하는 Artificial Analysis 모델 slug다. 공개 화면에 표시하지 않는다. */
    artificialAnalysisSlug: text.nullable().optional(),
    note: text.optional(),
  })
  .refine(({ epochModel, note }) => epochModel !== null || note !== undefined, {
    message: '대응하지 않는 모델은 사유(note)를 기록해야 한다',
  })

export const modelMappingSchema = z
  .object({
    schemaVersion: z.literal(1),
    sourceNote: text,
    catalog: z.array(catalogMappingSchema),
    selfHostCandidates: z.array(
      z.object({
        benchmarkModelKey: text,
        epochModel: text,
        artificialAnalysisSlug: text.nullable().optional(),
      }),
    ),
  })
  .superRefine((mapping, context) => {
    const ids = mapping.catalog.map(({ catalogModelId }) => catalogModelId)
    const keys = mapping.selfHostCandidates.map(({ benchmarkModelKey }) => benchmarkModelKey)
    if (new Set(ids).size !== ids.length || new Set(keys).size !== keys.length) {
      context.addIssue({ code: 'custom', message: '대응표의 모델 ID나 후보 키가 중복된다' })
    }
  })

export type ModelMappingDocument = z.output<typeof modelMappingSchema>
