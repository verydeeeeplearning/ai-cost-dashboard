export interface ObservedProviderPath {
  readonly sourceId: string
  readonly providerModelId: string
  readonly channel: string
  readonly region: string | null
}
export const providerPathKey = (path: ObservedProviderPath) =>
  JSON.stringify([path.sourceId, path.providerModelId, path.channel, path.region])

/** 일일 목록의 확인 상태다. 가격 확인의 30/90일 정책과 구분한다. */
export function listingFreshness(
  lastCompleteAt: Date | null,
  now: Date,
): 'current' | 'delayed' | 'unconfirmed' {
  return lastCompleteAt === null
    ? 'unconfirmed'
    : now.getTime() - lastCompleteAt.getTime() > 48 * 60 * 60 * 1000
      ? 'delayed'
      : 'current'
}

/** 최신 실행부터 검사한다. 불완전·실패 실행은 누락 횟수를 늘리거나 초기화하지 않는다. */
export function providerPathState(
  path: ObservedProviderPath,
  runs: readonly {
    readonly status: string
    readonly cursor: string | null
    readonly lastErrorCode: string | null
    readonly paths: readonly ObservedProviderPath[]
  }[],
  retirement?: {
    readonly effectiveDate: string
    readonly sourceRef: string
    readonly today: string
  },
) {
  if (retirement !== undefined)
    return {
      status:
        retirement.effectiveDate > retirement.today
          ? ('retirement_announced' as const)
          : ('retired' as const),
      missingCompleteRuns: 0,
      retirementAt: retirement.effectiveDate,
      retirementSourceRef: retirement.sourceRef,
    }
  let missingCompleteRuns = 0
  for (const run of runs) {
    if (run.status !== 'completed' || run.cursor !== null || run.lastErrorCode !== null) continue
    if (run.paths.some((row) => providerPathKey(row) === providerPathKey(path)))
      return {
        status: missingCompleteRuns === 0 ? ('observed' as const) : ('unconfirmed' as const),
        missingCompleteRuns,
      }
    if (++missingCompleteRuns === 3)
      return { status: 'retirement_review' as const, missingCompleteRuns }
  }
  return { status: 'unconfirmed' as const, missingCompleteRuns }
}

/** 원문 피드의 행 수를 분모로 사용하지 않는다. 연결 수는 등록 모델별로 1회만 센다. */
export function modelDataCoverage(
  registeredIds: readonly string[],
  priceIds: readonly string[],
  scores: readonly { readonly modelId: string; readonly metricId: string }[],
  metricIds: readonly string[],
) {
  const registered = new Set(registeredIds)
  return {
    registeredModels: registered.size,
    priceModels: new Set(priceIds.filter((id) => registered.has(id))).size,
    metrics: metricIds.map((metricId) => ({
      metricId,
      models: new Set(
        scores
          .filter((row) => row.metricId === metricId && registered.has(row.modelId))
          .map((row) => row.modelId),
      ).size,
    })),
  }
}
