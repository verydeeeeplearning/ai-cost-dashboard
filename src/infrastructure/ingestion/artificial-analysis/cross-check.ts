import type {
  ModelPerformanceSnapshotDocument,
  ModelMappingDocument,
} from '@/infrastructure/reference-data/model-performance-snapshot-schema'
import type { ArtificialAnalysisModel } from './connector'

/** 두 지수(left, right)를 모두 가진 모델이다. 값이 없으면 비교에서 제외한다. */
export interface PairedScore {
  readonly name: string
  readonly left: number | undefined
  readonly right: number | undefined
}

/** left 지수로 higher가 lower보다 높지만, right 지수로는 lower가 더 높은 모델 쌍이다. */
export interface OrderInversion {
  readonly higher: string
  readonly lower: string
}

/**
 * 두 지수의 순서가 반대인 모델 쌍을 찾는다. 한쪽 지수가 없거나, 어느 한쪽 지수의 값이 같은 쌍은 순서를 판단할 수
 * 없으므로 제외한다. 결과는 left 지수가 높은 모델 순서다.
 */
export function orderInversions(scores: readonly PairedScore[]): OrderInversion[] {
  const complete = scores
    .flatMap(({ name, left, right }) =>
      left === undefined || right === undefined ? [] : [{ name, left, right }],
    )
    .toSorted((a, b) => b.left - a.left)
  const inversions: OrderInversion[] = []
  for (const [index, higher] of complete.entries()) {
    for (const lower of complete.slice(index + 1)) {
      if (higher.left > lower.left && higher.right < lower.right) {
        inversions.push({ higher: higher.name, lower: lower.name })
      }
    }
  }
  return inversions
}

/** ECI의 원천 측정값만 읽는다. 시간·정답률 등 다른 지표로 대체하지 않는다. */
export function pairEpochScores(
  snapshot: ModelPerformanceSnapshotDocument,
  mapping: ModelMappingDocument,
  models: readonly ArtificialAnalysisModel[],
) {
  if (snapshot.schemaVersion !== 1 && snapshot.source.key !== 'epoch')
    throw new Error('Epoch 스냅숏만 교차 확인할 수 있다.')
  if (snapshot.schemaVersion === 3) {
    const eci = snapshot.metrics.find((metric) => metric.id === 'eci')
    if (
      !eci ||
      eci.kind !== 'index' ||
      eci.unit !== 'index' ||
      eci.family !== 'model_quality' ||
      eci.basis !== 'source_score'
    )
      throw new Error('형식 3은 원천 ECI 지수 정의가 필요하다.')
  }
  const slugOf = new Map<string, string | null | undefined>([
    ...mapping.catalog.map(
      (row) => [`catalog:${row.catalogModelId}`, row.artificialAnalysisSlug] as const,
    ),
    ...mapping.selfHostCandidates.map(
      (row) =>
        [`self_host_candidate:${row.benchmarkModelKey}`, row.artificialAnalysisSlug] as const,
    ),
  ])
  const aaBySlug = new Map(models.map((model) => [model.slug, model]))
  return snapshot.models.map((model) => {
    const subject = model.subject
    // 출처 전용 모델은 검토된 매핑이 없으므로 이름 유사도로 추측하지 않는다.
    const key =
      subject.kind === 'catalog'
        ? `catalog:${subject.catalogModelId}`
        : subject.kind === 'self_host_candidate'
          ? `self_host_candidate:${subject.benchmarkModelKey}`
          : undefined
    const slug = key === undefined ? undefined : slugOf.get(key)
    const eci =
      'measurements' in model
        ? model.measurements.find((row) => row.metric === 'eci')
        : model.scores.find((row) => row.metric === 'eci')
    return {
      name: model.sourceModel,
      slug,
      left: eci?.value == null ? undefined : Number(eci.value),
      right: slug == null ? undefined : aaBySlug.get(slug)?.intelligenceIndex,
    }
  })
}
