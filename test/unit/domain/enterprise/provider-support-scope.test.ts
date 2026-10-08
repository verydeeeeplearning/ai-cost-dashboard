import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { evaluateDecisionCase } from '@/domain/enterprise/decision-evaluation'
import type { AlternativeRevision } from '@/domain/enterprise/alternative'
import { caseRevision, makeAlternative } from './decision-fixtures'

function alternatives(): AlternativeRevision[] {
  return [makeAlternative(6), makeAlternative(8)].map((value) => ({
    ...value,
    assumptions: [
      { field: 'supportPlan', statement: 'business-hours-support included' },
      { field: 'includedServiceIds', statement: 'GPU,storage,business-hours-support' },
    ],
  }))
}
function evaluate(values: AlternativeRevision[], provider = true) {
  return evaluateDecisionCase(
    { ...caseRevision, decisionType: provider ? 'provider' : 'operating_model' },
    values,
  ).alternativeResults
}
describe('공급자 지원 범위의 비용 비교 gate', () => {
  it('같은 명시 범위는 기존 assumed 비교와 양성 전체 TCA를 유지한다', () => {
    const result = evaluate(alternatives())
    expect(result.every((item) => item.claimEligibility.fullTca)).toBe(true)
    expect(result.every((item) => item.comparability.status === 'assumed')).toBe(true)
  })
  for (const field of ['supportPlan', 'includedServiceIds']) {
    it(field + '만 다르면 전체와 직접 비용 비교를 차단한다', () => {
      const values = alternatives()
      values[1] = {
        ...values[1]!,
        assumptions: values[1]!.assumptions.map((item) =>
          item.field === field ? { ...item, statement: 'different-scope' } : item,
        ),
      }
      const result = evaluate(values)[1]!
      expect(result.comparability.status).toBe('different')
      expect(result.comparability.differences).toContain(
        field === 'supportPlan'
          ? 'PROVIDER_SUPPORT_SCOPE_DIFFERENT'
          : 'PROVIDER_INCLUDED_SERVICES_DIFFERENT',
      )
      expect(result.claimEligibility).toMatchObject({ fullTca: false, directCostComparison: false })
      expect(result.totalCost.status).toBe('calculated')
    })
  }
  for (const input of ['missing', 'duplicate', 'unknown', 'baseline-missing'] as const) {
    it(input + ' 지원 범위는 unknown이며 금액을 지우거나 완전 비교를 허용하지 않는다', () => {
      const values = alternatives(),
        index = input === 'baseline-missing' ? 0 : 1
      const current = values[index]!
      values[index] = {
        ...current,
        assumptions:
          input === 'missing' || input === 'baseline-missing'
            ? current.assumptions.filter((item) => item.field !== 'supportPlan')
            : input === 'duplicate'
              ? [...current.assumptions, { field: 'supportPlan', statement: 'other-support' }]
              : current.assumptions.map((item) =>
                  item.field === 'supportPlan' ? { ...item, statement: 'unknown' } : item,
                ),
      }
      const result = evaluate(values)[1]!
      expect(result.comparability).toEqual({
        status: 'unknown',
        differences: ['PROVIDER_SUPPORT_SCOPE_UNCONFIRMED'],
      })
      expect(result.claimEligibility).toMatchObject({ fullTca: false, directCostComparison: false })
      expect(result.totalCost.status).toBe('calculated')
    })
  }
  it('공백 지원 문장은 기존 엄격한 입력 검증에서 비교 전에 거부된다', () => {
    const values = alternatives()
    values[1] = {
      ...values[1]!,
      assumptions: values[1]!.assumptions.map((item) =>
        item.field === 'supportPlan' ? { ...item, statement: ' ' } : item,
      ),
    }
    expect(() => evaluate(values)).toThrow(InvalidInputError)
  })
  it('공급자 안건 이외의 기존 비용 비교에 지원 필드를 강제하지 않는다', () => {
    const values = [makeAlternative(6), makeAlternative(8)]
    expect(evaluate(values, false).every((item) => item.claimEligibility.fullTca)).toBe(true)
  })
})
