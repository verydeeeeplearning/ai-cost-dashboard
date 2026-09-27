interface CostStatus {
  readonly status: 'calculated' | 'unknown' | 'not_applicable'
}

/** 선택 조합의 기간 합계와 누적 합계에 미산정 금액이 있는지 확인한다. */
export function completenessOf(selected: {
  readonly periods: readonly {
    readonly total: CostStatus
    readonly cumulative: CostStatus
  }[]
  readonly cumulative: CostStatus
}): 'complete' | 'incomplete' {
  return selected.cumulative.status === 'unknown' ||
    selected.periods.some(
      (period) => period.total.status === 'unknown' || period.cumulative.status === 'unknown',
    )
    ? 'incomplete'
    : 'complete'
}
