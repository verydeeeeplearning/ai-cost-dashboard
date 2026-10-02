import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { ResultModelPerformanceDto } from '@/application/dtos/result-document'
import { ApplicationError } from '@/application/errors'
import { compareText } from '@/application/mappers/canonical-json'
import type {
  ModelPerformanceRepository,
  ModelPerformanceReadContext,
} from '@/application/ports/model-performance-repository'
import type { ScopedRelease } from '@/application/reference-data/reference-release'
import { performanceOf } from '@/application/reference-data/model-performance-snapshot'

/** 지정한 자료만 조회한다. 범위·모델 개정·지표가 다르면 최신 자료로 대체하지 않는다. */
export async function loadModelPerformanceReferences(
  input: Pick<ScenarioInput, 'references'>,
  dependencies: {
    readonly modelPerformance?: ModelPerformanceRepository
    readonly performanceContext?:
      ModelPerformanceReadContext | (() => ModelPerformanceReadContext | undefined)
  },
  release?: ScopedRelease,
  publicOnly = false,
): Promise<readonly ResultModelPerformanceDto[]> {
  const rows = input.references?.modelPerformanceSelections ?? []
  const snapshots = new Map<
    string,
    Awaited<ReturnType<ModelPerformanceRepository['getSnapshot']>>
  >()
  const evidence: ResultModelPerformanceDto[] = []
  const context =
    typeof dependencies.performanceContext === 'function'
      ? dependencies.performanceContext()
      : dependencies.performanceContext
  for (const [index, row] of rows.entries()) {
    const invalid = () =>
      new ApplicationError('INVALID_SCENARIO', '고정한 성능 근거를 확인할 수 없다.', [
        {
          path: `references.modelPerformanceSelections.${index}`,
          code: 'MODEL_PERFORMANCE_REFERENCE_INVALID',
          message: '스냅숏·모델 개정·지표·접근 범위를 확인한다.',
        },
      ])
    let snapshot = snapshots.get(row.snapshotId)
    if (snapshot === undefined) {
      if (dependencies.modelPerformance === undefined) throw invalid()
      try {
        snapshot = await dependencies.modelPerformance.getSnapshot(row.snapshotId, context)
      } catch {
        throw invalid()
      }
      snapshots.set(row.snapshotId, snapshot)
    }
    const scope = snapshot.source.scope
    if (publicOnly && scope?.kind !== 'public')
      throw new ApplicationError(
        'SHARE_STATE_PRIVATE_REFERENCE_BLOCKED',
        '내부 성능 근거는 공개 주소로 공유할 수 없다.',
      )
    const model = performanceOf(snapshot, { kind: 'catalog', catalogModelId: row.modelId })
    if (
      snapshot.schemaVersion !== 2 ||
      snapshot.snapshotId !== row.snapshotId ||
      snapshot.contentHash !== row.snapshotHash ||
      snapshot.source.withdrawal !== undefined ||
      scope === undefined ||
      (scope.kind === 'organization' &&
        (context === undefined ||
          context.organizationId.toLowerCase() !== scope.organizationId.toLowerCase() ||
          !context.actorUserId)) ||
      model?.modelRevisionId !== row.modelRevisionId ||
      (release !== undefined &&
        !release.modelRevisions?.some(
          (item) => item.modelId === row.modelId && item.modelRevisionId === row.modelRevisionId,
        )) ||
      row.metricIds.length === 0 ||
      row.metricIds.some(
        (id) =>
          !snapshot.metrics.some((metric) => metric.id === id) ||
          !model.scores.some((score) => score.metric === id),
      )
    )
      throw invalid()
    const metricIds = new Set(row.metricIds)
    const { current: _current, withdrawal: _withdrawal, ...source } = snapshot.source
    void _current
    void _withdrawal
    evidence.push({
      modelId: row.modelId,
      modelRevisionId: row.modelRevisionId,
      snapshotId: row.snapshotId,
      snapshotHash: row.snapshotHash,
      scope,
      source,
      sourceModel: model.sourceModel,
      scores: model.scores
        .filter((score) => metricIds.has(score.metric))
        .toSorted((a, b) => compareText(a.metric, b.metric))
        .map((score) => ({
          metric: score.metric,
          value: score.value.toString(),
          low: score.low?.toString() ?? null,
          high: score.high?.toString() ?? null,
          conditions: score.conditions ?? null,
        })),
      metrics: snapshot.metrics
        .filter((metric) => metricIds.has(metric.id))
        .toSorted((a, b) => compareText(a.id, b.id)),
    })
  }
  return evidence.toSorted(
    (a, b) => compareText(a.modelId, b.modelId) || compareText(a.snapshotId, b.snapshotId),
  )
}
