import type {
  AssumptionRange,
  ReferenceRelease,
  ScopedRelease,
  WorkloadSetSummary,
} from './reference-release'

/**
 * 기준정보 릴리스에 업무 묶음 하나를 적용한다. 기간, 업무, 기본 선택 조합, 기준안은 묶음의 값을 사용하고,
 * 민감도 범위는 그 묶음에 적용하는 범위만 남긴다. 릴리스에 없는 업무 묶음이면 값이 없다.
 */
export function scopeRelease(
  release: ReferenceRelease,
  workloadSetId: string,
): ScopedRelease | undefined {
  const set = release.workloadSets.find(({ id }) => id === workloadSetId)
  if (set === undefined) {
    return undefined
  }
  const scoped: ScopedRelease = {
    releaseId: release.releaseId,
    title: release.title,
    currency: release.currency,
    priceAsOf: release.priceAsOf,
    verification: release.verification,
    sourceNote: release.sourceNote,
    ...(release.publication === undefined ? {} : { publication: release.publication }),
    ...(release.modelRevisions === undefined ? {} : { modelRevisions: release.modelRevisions }),
    gpuSizing: release.gpuSizing,
    options: release.options,
    exchangeRates: release.exchangeRates,
    knownIssues: release.knownIssues,
    workloadSet: summaryOf(set),
    workloadSets: Object.freeze(release.workloadSets.map(summaryOf)),
    periods: set.periods,
    workloads: set.workloads,
    defaults: Object.freeze({
      ...release.defaults,
      selection: set.selection,
      baselineSelection: set.baselineSelection,
    }),
    assumptionRanges: Object.freeze(
      release.assumptionRanges
        .filter(({ workloadSetIds }) => workloadSetIds.includes(set.id))
        .map(({ assumptionId, label, note, sourceRef, low, high }) => {
          const range: AssumptionRange = {
            assumptionId,
            label,
            note,
            ...(sourceRef === undefined ? {} : { sourceRef }),
            low,
            high,
          }
          return Object.freeze(range)
        }),
    ),
  }
  return Object.freeze(scoped)
}

/** 릴리스의 기본 업무 묶음 ID다. 첫 번째 묶음이 기본 묶음이다. */
export function defaultWorkloadSetId(release: ReferenceRelease): string | undefined {
  return release.workloadSets[0]?.id
}

function summaryOf({ id, name, description }: WorkloadSetSummary): WorkloadSetSummary {
  return Object.freeze({ id, name, description })
}
