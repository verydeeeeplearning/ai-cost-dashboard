import type {
  ModelPerformanceMetric,
  ModelPerformanceMetricId,
  ModelPerformanceSubject,
} from '@/application/reference-data/model-performance-snapshot'
import { DECIMAL_SCALE } from '@/domain/value-objects/decimal'
import type {
  ModelMappingDocument,
  ModelPerformanceSnapshotDocument,
} from '@/infrastructure/reference-data/model-performance-snapshot-schema'
import type { EpochBenchmarkData, EpochEciRow } from './connector'

/** Epoch AI가 지정한 출처 표시 문구다(benchmark_data.zip의 README.md). */
export const EPOCH_CITATION =
  'Epoch AI, ‘Capabilities & benchmarking’. Published online at epoch.ai. Retrieved from ‘https://epoch.ai/benchmarks’ [online resource].'

/** 스냅숏에 포함하는 지표와 Epoch AI 벤치마크 이름의 대응이다. ECI는 ECI 표에서 읽는다. */
const METRICS: readonly (ModelPerformanceMetric & { readonly benchmark?: string })[] = [
  { id: 'eci', name: 'ECI', kind: 'index' },
  { id: 'gpqa_diamond', name: 'GPQA diamond', kind: 'accuracy', benchmark: 'GPQA diamond' },
  {
    id: 'swe_bench_verified',
    name: 'SWE-Bench verified',
    kind: 'accuracy',
    benchmark: 'SWE-Bench verified',
  },
  {
    id: 'otis_mock_aime',
    name: 'OTIS Mock AIME 2024-2025',
    kind: 'accuracy',
    benchmark: 'OTIS Mock AIME 2024-2025',
  },
]

interface MappedSubject {
  readonly subject: ModelPerformanceSubject
  readonly epochModel: string | null
  readonly note?: string
}

/**
 * Epoch AI 자료와 모델 대응표로 모델 성능 스냅숏을 만든다. 대응표의 모델만 포함하고, 대응하지 않은 모델과 Epoch AI
 * 자료에 없는 모델은 사유와 함께 제외 목록에 기록한다. 점수는 소수점 이하 12자리 이하의 10진 문자열로 바꾼다.
 */
export function buildModelPerformanceSnapshot(
  data: EpochBenchmarkData,
  mapping: ModelMappingDocument,
): ModelPerformanceSnapshotDocument {
  const retrievedAt = data.request.retrievedAt.slice(0, 10)
  const eciByModel = new Map(data.eci.map((row) => [row.model, row]))
  const subjects: MappedSubject[] = [
    ...mapping.catalog.map(({ catalogModelId, epochModel, note }) => ({
      subject: { kind: 'catalog' as const, catalogModelId },
      epochModel,
      ...(note === undefined ? {} : { note }),
    })),
    ...mapping.selfHostCandidates.map(({ benchmarkModelKey, epochModel }) => ({
      subject: { kind: 'self_host_candidate' as const, benchmarkModelKey },
      epochModel,
    })),
  ]
  const models: ModelPerformanceSnapshotDocument['models'] = []
  const excluded: ModelPerformanceSnapshotDocument['excluded'] = []
  for (const { subject, epochModel, note } of subjects) {
    const row = epochModel === null ? undefined : eciByModel.get(epochModel)
    if (epochModel === null) {
      excluded.push({ subject, reason: 'not_mapped', ...(note === undefined ? {} : { note }) })
    } else if (row === undefined) {
      excluded.push({ subject, reason: 'source_missing', note: epochModel })
    } else {
      models.push({
        subject,
        sourceModel: row.model,
        organization: row.organization,
        accessibility: row.accessibility,
        releaseDate: row.releaseDate,
        scores: scoresOf(row, data),
      })
    }
  }
  return {
    schemaVersion: 1,
    snapshotId: `epoch-${retrievedAt}`,
    source: {
      name: 'Epoch AI',
      title: 'Capabilities & benchmarking',
      url: 'https://epoch.ai/benchmarks',
      license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      citation: EPOCH_CITATION,
      retrievedAt,
      request: data.request,
    },
    metrics: METRICS.map(({ id, name, kind }) => ({ id, name, kind })),
    models,
    excluded,
  }
}

function scoresOf(
  row: EpochEciRow,
  data: EpochBenchmarkData,
): ModelPerformanceSnapshotDocument['models'][number]['scores'] {
  const performance = new Map(
    data.benchmarks
      .filter(({ model }) => model === row.model)
      .map(({ benchmark, performance: value }) => [benchmark, value]),
  )
  const scores: { metric: ModelPerformanceMetricId; value: string; low?: string; high?: string }[] =
    [
      {
        metric: 'eci',
        value: toDecimalText(row.eci),
        ...(row.eciLow === undefined || row.eciHigh === undefined
          ? {}
          : { low: toDecimalText(row.eciLow), high: toDecimalText(row.eciHigh) }),
      },
    ]
  for (const { id, benchmark } of METRICS) {
    const value = benchmark === undefined ? undefined : performance.get(benchmark)
    if (value !== undefined) {
      scores.push({ metric: id, value: toDecimalText(value) })
    }
  }
  return scores
}

/**
 * 숫자 문자열(지수 표기 포함)을 소수점 이하 12자리 이하의 10진 문자열로 바꾸고, 소수점 뒤의 0을 지운다. 원래 값은
 * 배정밀도 부동소수점으로 기록된 값이므로, Number로 해석한 뒤 반올림해도 원래 값의 정밀도를 잃지 않는다.
 */
export function toDecimalText(raw: string): string {
  const value = raw.trim() === '' ? Number.NaN : Number(raw)
  if (!Number.isFinite(value)) {
    throw new Error(`숫자가 아니다: ${raw}`)
  }
  const fixed = value.toFixed(DECIMAL_SCALE)
  const trimmed = fixed.includes('.') ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed
  return trimmed === '-0' ? '0' : trimmed
}

/** 자체 운영 후보의 대응 확인에 필요한 필드다. */
export interface CandidateKey {
  readonly benchmarkModelKey: string
  readonly catalogModelId: string | null
}

/**
 * 대응표가 모델 목록의 모든 모델과 모델 목록에 없는 자체 운영 후보를 포함하는지 확인한다. 모델 목록에 있는 후보는 모델
 * 목록 ID로 대응하므로 후보 키를 따로 요구하지 않는다. 문제가 없으면 빈 배열을 반환한다.
 */
export function mappingCoverageIssues(
  mapping: ModelMappingDocument,
  catalogModelIds: readonly string[],
  candidates: readonly CandidateKey[],
): string[] {
  const mapped = new Set(mapping.catalog.map(({ catalogModelId }) => catalogModelId))
  const catalog = new Set(catalogModelIds)
  const mappedKeys = new Set(
    mapping.selfHostCandidates.map(({ benchmarkModelKey }) => benchmarkModelKey),
  )
  const issues: string[] = []
  const missing = catalogModelIds.filter((id) => !mapped.has(id))
  const extra = [...mapped].filter((id) => !catalog.has(id))
  const missingKeys = candidates
    .filter(
      ({ catalogModelId, benchmarkModelKey }) =>
        catalogModelId === null && !mappedKeys.has(benchmarkModelKey),
    )
    .map(({ benchmarkModelKey }) => benchmarkModelKey)
  if (missing.length > 0) issues.push(`대응표에 없는 모델 목록 ID: ${missing.join(', ')}`)
  if (extra.length > 0) issues.push(`모델 목록에 없는 대응표 ID: ${extra.join(', ')}`)
  if (missingKeys.length > 0)
    issues.push(`대응표에 없는 자체 운영 후보 키: ${missingKeys.join(', ')}`)
  return issues
}
