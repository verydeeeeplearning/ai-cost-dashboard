import { Decimal } from '@/domain/value-objects/decimal'

export interface RawModelPerformanceScore {
  readonly metric: string
  readonly value: string
  readonly low?: string
  readonly high?: string
  readonly conditions?: Readonly<Record<string, string>>
}

/** 점수 범위·신뢰 구간·중복을 검사한다. */
export function modelPerformanceScoreIssues(
  scores: readonly RawModelPerformanceScore[],
  metrics: ReadonlyMap<string, 'index' | 'accuracy'>,
): string[] {
  const issues: string[] = []
  const seen = new Set<string>()
  for (const score of scores) {
    try {
      const kind = metrics.get(score.metric)
      const value = Decimal.parse(score.value)
      if (
        kind === undefined ||
        seen.has(score.metric) ||
        value.isNegative() ||
        (kind === 'accuracy' && value.compare(Decimal.ONE) > 0)
      )
        issues.push('점수 범위 또는 지표를 확인해야 한다.')
      if ((score.low === undefined) !== (score.high === undefined))
        issues.push('신뢰 구간을 함께 기록해야 한다.')
      if (score.low !== undefined && score.high !== undefined) {
        const low = Decimal.parse(score.low),
          high = Decimal.parse(score.high)
        if (
          low.isNegative() ||
          low.compare(value) > 0 ||
          value.compare(high) > 0 ||
          (kind === 'accuracy' && high.compare(Decimal.ONE) > 0)
        )
          issues.push('신뢰 구간을 확인해야 한다.')
      }
      seen.add(score.metric)
    } catch {
      issues.push('점수의 10진 문자열을 확인해야 한다.')
    }
  }
  return issues
}
