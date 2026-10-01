import type { SourcePage } from '@/application/platform/ports/source-connector'
import type {
  CandidateIssue,
  IngestionRunRecord,
  PublishedModelMapping,
} from '@/application/platform/ports/ingestion'
import { resolveProviderModel } from '@/domain/platform/catalog/model-mapping'
import { PlatformDomainError } from '@/domain/platform/platform-error'
import { ARTIFICIAL_ANALYSIS_METRICS } from '@/application/reference-data/model-performance-snapshot'
import {
  modelPerformanceScoreIssues,
  type RawModelPerformanceScore,
} from '@/domain/platform/benchmarks/model-performance-score'

/** 고정 대응을 연결한 성능 후보다. 미대응·잘못된 점수도 원문과 사유를 보존한다. */
export function normalizeModelPerformanceRows(
  rows: NonNullable<SourcePage['modelPerformanceRows']>,
  run: IngestionRunRecord,
  mappings: readonly PublishedModelMapping[],
  rawHash: string,
) {
  return rows.map((row) => {
    const issues: CandidateIssue[] = []
    let modelId: string | null = null,
      modelRevisionId: string | null = null,
      modelAliasId: string | null = null
    try {
      modelId = resolveProviderModel({ sourceId: run.sourceId, ...row }, mappings)
      const mapping = mappings.find(
        (item) =>
          item.sourceId === run.sourceId &&
          item.providerModelId === row.providerModelId &&
          item.channel === row.channel &&
          item.region === row.region,
      )!
      modelRevisionId = mapping.modelRevisionId
      modelAliasId = mapping.aliasId
    } catch (error) {
      if (!(error instanceof PlatformDomainError)) throw error
      issues.push({ code: error.code, severity: 'blocking', field: 'providerModelId' })
    }
    const scores = Array.isArray(row.payload.scores) ? row.payload.scores : []
    const metrics = new Map<string, 'index' | 'accuracy'>([
      ['eci', 'index'],
      ['gpqa_diamond', 'accuracy'],
      ['swe_bench_verified', 'accuracy'],
      ['otis_mock_aime', 'accuracy'],
      ...ARTIFICIAL_ANALYSIS_METRICS.map((row) => [row.id, row.kind] as const),
    ])
    if (scores.length === 0)
      issues.push({ code: 'MODEL_PERFORMANCE_MISSING', severity: 'warning', field: 'scores' })
    if (
      scores.some(
        (score) =>
          typeof score !== 'object' ||
          score === null ||
          typeof score.metric !== 'string' ||
          typeof score.value !== 'string',
      ) ||
      modelPerformanceScoreIssues(scores as RawModelPerformanceScore[], metrics).length > 0
    )
      issues.push({ code: 'MODEL_PERFORMANCE_INVALID', severity: 'blocking', field: 'scores' })
    return {
      kind: 'model_performance' as const,
      logicalKey: JSON.stringify([row.providerModelId, row.channel, row.region]),
      payload: {
        ...row.payload,
        providerModelId: row.providerModelId,
        channel: row.channel,
        region: row.region,
        modelId,
        modelRevisionId,
        modelAliasId,
        modelMappingReleaseId: run.modelMappingReleaseId ?? null,
        sourceId: run.sourceId,
        scope: run.scope,
        parserVersion: run.parserVersion,
        rawHash,
      },
      issues,
      rowLocation: row.location,
    }
  })
}
