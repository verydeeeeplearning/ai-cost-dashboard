import { ApplicationError } from '@/application/errors'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { modelPerformanceContentOf } from '@/application/reference-data/model-performance-content'
import type { ModelPerformanceSnapshotV3 } from '@/application/reference-data/model-performance-v3'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { parseModelPerformanceSnapshot } from '@/infrastructure/reference-data/json-model-performance-repository'
import { modelPerformanceV3SnapshotSchema } from '@/infrastructure/reference-data/model-performance-snapshot-schema'
import { decimalString } from '@/infrastructure/reference-data/value-schema'

export interface MetrPinnedSource {
  readonly url: string
  readonly retrievedAt: string
  readonly rawHash: string
  readonly projectionHash: string
  readonly bytes: number
}

const decimal = z
  .union([decimalString, z.number().finite().nonnegative().transform(String)])
  .nullable()
const horizon = z.object({
  estimate: decimal,
  ci_low: decimal.optional(),
  ci_high: decimal.optional(),
})
const inputSchema = z.object({
  benchmark_name: z.enum(['METR-Horizon-v1.0', 'METR-Horizon-v1.1']),
  long_tasks_version: z.string().regex(/^[a-f0-9]{40}$/),
  results: z
    .record(
      z.string().min(1).max(200),
      z.object({
        benchmark_name: z.enum(['METR-Horizon-v1.0', 'METR-Horizon-v1.1']),
        release_date: z.string(),
        scaffolds: z.array(z.string().min(1).max(200).nullable()).min(1).max(32),
        metrics: z.object({
          p50_horizon_length: horizon.optional(),
          p80_horizon_length: horizon.optional(),
        }),
      }),
    )
    .refine((rows) => Object.keys(rows).length > 0 && Object.keys(rows).length <= 100),
})
const pinnedSourceSchema = z.object({
  url: z.url(),
  retrievedAt: z.iso.datetime({ offset: true }),
  bytes: z.number().int().positive(),
  rawHash: z.string().regex(/^[a-f0-9]{64}$/),
  projectionHash: z.string().regex(/^[a-f0-9]{64}$/),
})

export async function buildMetrTimeHorizonDocument(document: unknown, source: MetrPinnedSource) {
  const parsed = inputSchema.safeParse(document)
  const pinned = pinnedSourceSchema.safeParse(source)
  if (!parsed.success || !pinned.success)
    throw new ApplicationError(
      'REFERENCE_DATA_INVALID',
      'METR 원값·조건·고정 출처를 확인해야 합니다.',
    )
  const data = parsed.data
  const version = data.benchmark_name === 'METR-Horizon-v1.0' ? 'TH1.0' : 'TH1.1'
  if (
    source.url !==
    `https://metr.org/assets/benchmark_results_${version === 'TH1.0' ? '1_0' : '1_1'}.yaml`
  )
    throw new ApplicationError('REFERENCE_DATA_INVALID', 'METR suite와 고정 출처가 다릅니다.')
  const metrics = [
    {
      id: 'p50_horizon_length',
      name: '50% 시간 지평',
      kind: 'duration' as const,
      unit: 'min',
      family: 'external_time_horizon' as const,
      basis: 'human_task_length' as const,
    },
    {
      id: 'p80_horizon_length',
      name: '80% 시간 지평',
      kind: 'duration' as const,
      unit: 'min',
      family: 'external_time_horizon' as const,
      basis: 'human_task_length' as const,
    },
  ]
  const models = Object.entries(data.results).map(([sourceModel, row]) => ({
    subject: { kind: 'source_model' as const, sourceModelKey: sourceModel },
    sourceModel,
    organization: null,
    accessibility: null,
    releaseDate: row.release_date,
    measurements: metrics.map((metric) => {
      const value = row.metrics[metric.id as keyof typeof row.metrics]
      return {
        metric: metric.id,
        value: value?.estimate ?? null,
        low: value?.ci_low ?? null,
        high: value?.ci_high ?? null,
        confidence: value ? { level: null, method: null, sourceRef: null } : null,
        conditions: {
          successThreshold: metric.id === 'p50_horizon_length' ? '0.5' : '0.8',
          suiteVersion: row.benchmark_name === 'METR-Horizon-v1.0' ? 'TH1.0' : 'TH1.1',
          scaffolds: row.scaffolds,
          inferenceConditions: {
            documentSuiteVersion: version,
            documentLongTasksVersion: data.long_tasks_version,
            rowLongTasksVersion: 'not_declared_per_row',
            comparisonScope: 'same_row_suite_and_scaffold',
            projectionHash: source.projectionHash,
            projectionAlgorithm: 'yaml-json-preserve-scalars/1',
            methodology: 'https://arxiv.org/abs/2503.14499v4',
            interpretation: 'logistic fitted external task-duration reference',
            pageUpdateStatus: 'ended',
          },
        },
        derivation: 'unknown' as const,
        evaluatedAt: null,
      }
    }),
  }))
  const body = {
    schemaVersion: 3 as const,
    snapshotId: '',
    contentHash: '',
    source: {
      key: 'metr',
      sourceId: '683742ae-2e92-4839-8958-408fc4119002',
      scope: { kind: 'public' as const },
      name: 'METR',
      title: `METR Time Horizon ${version}`,
      url: source.url,
      parserVersion: 'metr-horizon/1',
      rawHash: source.rawHash,
      license: 'unconfirmed',
      licenseUrl: 'https://metr.org/time-horizons/',
      citation:
        'METR, Measuring AI Ability to Complete Long Software Tasks, arXiv:2503.14499v4. Dataset redistribution rights unconfirmed.',
      retrievedAt: source.retrievedAt.slice(0, 10),
      request: {
        url: source.url,
        status: 200,
        bytes: source.bytes,
        retrievedAt: source.retrievedAt,
        sha256: source.rawHash,
        rows: { models: models.length },
      },
      kind: 'public_reference' as const,
      referenceRights: 'unconfirmed' as const,
      lastActiveUpdate: '2026-09-08',
      reliabilityLimit: {
        value: '960',
        unit: 'min',
        reason: 'Measurements above 16 hrs are unreliable with the current task suite.',
      },
    },
    metrics,
    models,
    excluded: [],
    sourceExclusions: [],
  }
  const contentHash = await new Sha256Hasher().sha256Hex(
    canonicalJson(modelPerformanceContentOf(body)),
  )
  const normalized = modelPerformanceV3SnapshotSchema.safeParse({
    ...body,
    contentHash,
    snapshotId: `mperf-metr-${contentHash}`,
  })
  if (!normalized.success)
    throw new ApplicationError('REFERENCE_DATA_INVALID', 'METR 값·CI·단위·조건을 확인해야 합니다.')
  return normalized.data
}

/** 고정 공개 결과를 전문가 과제 길이로 읽으며 고객 품질·API 지연으로 전환하지 않습니다. */
export async function normalizeMetrTimeHorizons(
  document: unknown,
  source: MetrPinnedSource,
): Promise<ModelPerformanceSnapshotV3> {
  const normalized = await buildMetrTimeHorizonDocument(document, source)
  const result = await parseModelPerformanceSnapshot(normalized.snapshotId, normalized)
  if (result.schemaVersion !== 3)
    throw new ApplicationError('REFERENCE_DATA_INVALID', 'METR 형식3 자료가 필요합니다.')
  return result
}
