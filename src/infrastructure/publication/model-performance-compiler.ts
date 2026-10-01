import 'server-only'
import type { ModelPerformanceCompiler } from '@/application/platform/ports/model-performance-compiler'
import { ARTIFICIAL_ANALYSIS_METRICS } from '@/application/reference-data/model-performance-snapshot'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson, compareText } from '@/application/mappers/canonical-json'
import { modelPerformanceContentOf } from '@/application/reference-data/model-performance-content'
import { EPOCH_CITATION, EPOCH_METRICS } from '@/infrastructure/ingestion/epoch/build-snapshot'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import {
  modelPerformanceContentSchema,
  versionedModelPerformanceSnapshotSchema,
} from '@/infrastructure/reference-data/model-performance-snapshot-schema'

/** 검토한 후보만 정규 내용으로 변환한다. 원문 재조회나 현재 가격 포인터 조회는 수행하지 않는다. */
export class CandidateModelPerformanceCompiler implements ModelPerformanceCompiler {
  async compile(input: Parameters<ModelPerformanceCompiler['compile']>[0]) {
    const aa = input.source.connectorType === 'artificial-analysis-free'
    if (
      (!aa && input.source.connectorType !== 'epoch-model-performance') ||
      (aa && input.source.scope.kind !== 'organization')
    )
      throw new PlatformError('VALIDATION_FAILED', '등록한 성능 출처의 변환기가 필요하다.')
    const excluded = new Map(input.excluded.map((row) => [row.candidateId, row.reason]))
    const evidence = input.evidence[0]
    if (evidence === undefined || (!aa && input.evidence.length !== 1))
      throw new PlatformError('VALIDATION_FAILED', '완전한 성능 원문 1개가 필요하다.')
    const rawPageHashes = input.evidence.map((row) => ({
      pageIndex: row.pageIndex,
      rawHash: row.rawHash,
    }))
    const rawHash =
      input.evidence.length === 1
        ? evidence.rawHash
        : await new Sha256Hasher().sha256Hex(canonicalJson(rawPageHashes))
    if (
      aa &&
      input.candidates.some(
        (row) =>
          row.payload.intelligenceIndexVersion !==
          input.candidates[0]?.payload.intelligenceIndexVersion,
      )
    )
      throw new PlatformError('VALIDATION_FAILED', '같은 수집의 AA 지수 버전이 다르다.')
    const source = {
      key: aa ? 'artificial-analysis' : 'epoch',
      sourceId: input.source.id,
      scope: input.source.scope,
      parserVersion: input.run.parserVersion,
      rawHash,
      ...(aa ? { rawPageHashes } : {}),
      name: aa ? 'Artificial Analysis' : 'Epoch AI',
      title: aa ? 'Free language model indices' : 'Capabilities & benchmarking',
      url: aa ? 'https://artificialanalysis.ai/data-api/docs' : 'https://epoch.ai/benchmarks',
      license: aa ? 'Free API, internal use only, attribution required' : 'CC BY 4.0',
      licenseUrl: aa
        ? 'https://artificialanalysis.ai/data-api'
        : 'https://creativecommons.org/licenses/by/4.0/',
      citation: aa ? 'Artificial Analysis (https://artificialanalysis.ai/)' : EPOCH_CITATION,
    }
    const models = input.candidates
      .filter((row) => !excluded.has(row.id))
      .map(({ payload: row }) => ({
        subject: { kind: 'catalog', catalogModelId: row.modelId },
        sourceModel: row.sourceModel ?? row.name,
        organization: row.organization ?? '',
        accessibility: row.accessibility ?? '',
        releaseDate: row.releaseDate ?? null,
        providerModelId: row.providerModelId,
        channel: row.channel,
        region: row.region ?? null,
        modelRevisionId: row.modelRevisionId,
        modelAliasId: row.modelAliasId,
        scores: row.scores,
        ...(aa && row.sourceValues !== undefined ? { sourceValues: row.sourceValues } : {}),
      }))
      .sort((a, b) => compareText(String(a.sourceModel), String(b.sourceModel)))
    const parsed = modelPerformanceContentSchema.safeParse({
      schemaVersion: 2,
      source,
      models,
      metrics: (aa ? ARTIFICIAL_ANALYSIS_METRICS : EPOCH_METRICS).map(({ id, name, kind }) => ({
        id,
        name,
        kind,
      })),
      excluded: [],
      sourceExclusions: input.candidates
        .filter((row) => excluded.has(row.id))
        .map((row) => ({
          providerModelId: row.payload.providerModelId,
          reason: row.payload.modelId === null ? 'not_mapped' : 'metrics_missing',
          note: excluded.get(row.id)?.trim(),
        }))
        .sort((a, b) => compareText(String(a.providerModelId), String(b.providerModelId))),
    })
    if (!parsed.success)
      throw new PlatformError('VALIDATION_FAILED', '성능 후보의 고정 참조·형식이 잘못되었다.')
    const contentHash = await new Sha256Hasher().sha256Hex(canonicalJson(parsed.data))
    const rowCounts = input.candidates[0]?.payload.sourceRows
    const counts =
      typeof rowCounts === 'object' && rowCounts !== null
        ? (rowCounts as Record<string, unknown>)
        : {}
    const sourceRows =
      typeof counts.eci === 'number' &&
      Number.isInteger(counts.eci) &&
      counts.eci >= 0 &&
      typeof counts.benchmarks === 'number' &&
      Number.isInteger(counts.benchmarks) &&
      counts.benchmarks >= 0
    if (
      sourceRows &&
      input.candidates.some(
        (row) => canonicalJson(row.payload.sourceRows) !== canonicalJson(rowCounts),
      )
    )
      throw new PlatformError('INTEGRITY_VIOLATION', '같은 원문의 전체 행 수가 다르다.')
    const request = {
      url: evidence.sourceUrl,
      status: 200,
      bytes: input.evidence.reduce((sum, row) => sum + row.byteLength, 0),
      sha256: rawHash,
      retrievedAt: evidence.observedAt.toISOString(),
      rows: {
        eci: sourceRows
          ? counts.eci
          : models.filter((row) =>
              (row.scores as { metric: string }[]).some((score) => score.metric === 'eci'),
            ).length,
        benchmarks: sourceRows
          ? counts.benchmarks
          : models.reduce(
              (sum, row) =>
                sum +
                (row.scores as { metric: string }[]).filter((score) => score.metric !== 'eci')
                  .length,
              0,
            ),
      },
    }
    const snapshot = versionedModelPerformanceSnapshotSchema.safeParse({
      ...parsed.data,
      contentHash,
      snapshotId: `mperf-${source.key}-${contentHash}`,
      source: { ...source, retrievedAt: evidence.observedAt.toISOString().slice(0, 10), request },
    })
    if (!snapshot.success)
      throw new PlatformError('VALIDATION_FAILED', '성능 지표의 점수·조건·중복을 확인해야 한다.')
    return {
      snapshotId: snapshot.data.snapshotId,
      contentHash,
      payload: modelPerformanceContentOf(snapshot.data),
      sourceMetadata: {
        rowCountBasis: sourceRows ? 'source_archive' : 'reviewed_candidate_scores',
        ...(aa
          ? {
              requestHashBasis:
                input.evidence.length === 1 ? 'single_page_bytes' : 'ordered_page_hashes',
              requests: input.evidence.map((row) => ({
                pageIndex: row.pageIndex,
                url: row.sourceUrl,
                status: 200,
                bytes: row.byteLength,
                sha256: row.rawHash,
                retrievedAt: row.observedAt.toISOString(),
              })),
            }
          : {}),
        retrievedAt: snapshot.data.source.retrievedAt,
        request: snapshot.data.source.request,
      },
    }
  }
}
