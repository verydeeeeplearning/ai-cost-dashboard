export interface FxObservation {
  readonly from: string
  readonly to: string
  readonly provider: string
  readonly asOf: string
  readonly rate: string
}

/** 같은 기간을 다시 수집해도 관측일을 변경하지 않습니다. 이미 발행한 관측의 정정은 검토합니다. */
export function assessFxObservations(
  incoming: readonly FxObservation[],
  published: readonly FxObservation[],
  today: string,
): string | null {
  if (!published.length) return 'INITIAL_FX_REVIEW_REQUIRED'
  const series = published[0]!
  const latestDate = published.reduce((date, row) => (row.asOf > date ? row.asOf : date), '')
  const previous = new Map(published.map((row) => [row.asOf, row.rate]))
  const seen = new Map<string, string>()
  for (const row of incoming) {
    if (row.from !== series.from || row.to !== series.to || row.provider !== series.provider)
      return 'FX_SERIES_CHANGED'
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.asOf) || row.asOf > today) return 'FX_DATE_INVALID'
    if (seen.has(row.asOf) && seen.get(row.asOf) !== row.rate) return 'FX_CONFLICTING_OBSERVATIONS'
    seen.set(row.asOf, row.rate)
    if (
      (previous.has(row.asOf) && previous.get(row.asOf) !== row.rate) ||
      (!previous.has(row.asOf) && row.asOf <= latestDate)
    )
      return 'HISTORICAL_CORRECTION_REVIEW_REQUIRED'
  }
  return null
}
