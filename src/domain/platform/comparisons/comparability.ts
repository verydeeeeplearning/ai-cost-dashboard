import type { ComparisonBasis } from '@/domain/platform/calculations/calculation-run'

/** 비교를 차단하는 사유나 비교 결과에 붙이는 안내다. */
export interface ComparisonIssue {
  readonly code: string
  readonly details: Readonly<Record<string, unknown>>
}

/** 두 실행의 기간 구성(기간 ID와 개월 수)이 같은지 확인한다. */
export function sameHorizon(left: ComparisonBasis, right: ComparisonBasis): boolean {
  return (
    left.periods.length === right.periods.length &&
    left.periods.every(
      (period, index) =>
        period.periodId === right.periods[index]?.periodId &&
        period.months === right.periods[index]?.months,
    )
  )
}

/** 두 실행의 업무 묶음과 업무 목록이 같은지 확인한다. 업무 순서는 비교하지 않는다. */
export function sameWorkloadScope(left: ComparisonBasis, right: ComparisonBasis): boolean {
  const ids = [...new Set(left.workloadIds)].sort(),
    other = [...new Set(right.workloadIds)].sort()
  return (
    left.workloadSetId === right.workloadSetId &&
    ids.length === other.length &&
    ids.every((id, index) => id === other[index])
  )
}

/** 두 실행의 업무별 비용 포함 범위가 같은지 확인한다. */
export function sameCostScope(left: ComparisonBasis, right: ComparisonBasis): boolean {
  const workloads = [...new Set([...left.workloadIds, ...right.workloadIds])]
  return workloads.every((workloadId) => {
    const before = left.costScope[workloadId] ?? {},
      after = right.costScope[workloadId] ?? {}
    const keys = new Set([...Object.keys(before), ...Object.keys(after)])
    return [...keys].every((key) => before[key] === after[key])
  })
}

/**
 * 통화·기간·업무 범위의 차단 사유를 반환한다. 예산 비교와 저장 비교가 같은 규칙을 사용한다. 기준 실행의 계산 통화가
 * 따로 있으면(예: 승인 예산의 스냅숏) baselineCurrency로 함께 확인한다.
 */
export function basisIssues(
  left: ComparisonBasis,
  right: ComparisonBasis,
  baselineCurrency: string = left.calculationCurrency,
): ComparisonIssue[] {
  const issues: ComparisonIssue[] = []
  if (
    left.calculationCurrency !== right.calculationCurrency ||
    baselineCurrency !== left.calculationCurrency
  )
    issues.push({
      code: 'CURRENCY_MISMATCH',
      details: { baseline: baselineCurrency, forecast: right.calculationCurrency },
    })
  if (!sameHorizon(left, right)) issues.push({ code: 'HORIZON_MISMATCH', details: {} })
  if (!sameWorkloadScope(left, right)) issues.push({ code: 'WORKLOAD_SCOPE_MISMATCH', details: {} })
  return issues
}
