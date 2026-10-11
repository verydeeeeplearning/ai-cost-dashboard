import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import type { EnterprisePeriod } from '@/domain/enterprise/context'

export interface DecisionPortfolioComparisonScope {
  readonly period: EnterprisePeriod
  readonly currency: string
  readonly costScope: 'full_tca' | 'direct_only' | 'unknown'
}
/** 비교 범위만 확인하며 금액 차이나 기간 배분값은 만들지 않습니다. */
export function decisionPortfolioComparisonReason(
  a: DecisionPortfolioComparisonScope,
  b: DecisionPortfolioComparisonScope,
): string | null {
  if (!sameEnterprisePeriod(a.period, b.period)) return 'COMPARISON_PERIOD_MISMATCH'
  if (a.currency !== b.currency) return 'COMPARISON_CURRENCY_MISMATCH'
  if (a.costScope !== b.costScope) return 'COMPARISON_COST_SCOPE_MISMATCH'
  if (a.costScope === 'unknown') return 'COMPARISON_COST_SCOPE_UNCONFIRMED'
  return null
}
