import { describe, expect, it } from 'vitest'
import { decisionPortfolioComparisonReason } from '@/application/enterprise/mappers/decision-portfolio-comparison'

describe('저장 투자 조합의 비교 범위', () => {
  const scope = {
    period: { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' },
    currency: 'KRW',
    costScope: 'direct_only' as const,
  }
  it('같은 확인 범위만 비교합니다', () => {
    expect(decisionPortfolioComparisonReason(scope, scope)).toBeNull()
  })
  it.each([
    [
      { ...scope, period: { ...scope.period, end: '2026-12-01T00:00:00Z' } },
      'COMPARISON_PERIOD_MISMATCH',
    ],
    [{ ...scope, currency: 'USD' }, 'COMPARISON_CURRENCY_MISMATCH'],
    [{ ...scope, costScope: 'full_tca' as const }, 'COMPARISON_COST_SCOPE_MISMATCH'],
  ])('다른 범위는 금액을 다시 만들지 않고 제한합니다', (other, expected) => {
    expect(decisionPortfolioComparisonReason(scope, other)).toBe(expected)
  })
  it('양쪽 미확인도 확인된 동일 범위로 격상하지 않습니다', () => {
    const unknown = { ...scope, costScope: 'unknown' as const }
    expect(decisionPortfolioComparisonReason(unknown, unknown)).toBe(
      'COMPARISON_COST_SCOPE_UNCONFIRMED',
    )
  })
})
