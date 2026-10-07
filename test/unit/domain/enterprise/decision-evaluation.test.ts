import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { evaluateDecisionCase } from '@/domain/enterprise/decision-evaluation'
import { calculatedCost, unknownCost } from '@/domain/value-objects/cost-value'
import { caseRevision, decisionPeriod, makeAlternative, won, uid } from './decision-fixtures'

describe('고정 안건 순수 평가', () => {
  it('비용 범위 미확인의 알려진 400만 원을 전체 비용이나 1000만 원 예산 충족으로 표시하지 않는다', () => {
    const budget = {
      id: uid(135),
      kind: 'budget' as const,
      operator: 'lte' as const,
      threshold: '10000000',
      required: true,
    }
    const result = evaluateDecisionCase({ ...caseRevision, constraints: [budget] }, [
      makeAlternative(6),
      { ...makeAlternative(8, '4000000'), costCoverage: 'unknown' },
    ])
    expect(result.alternativeResults[1]!.totalCost).toEqual(
      unknownCost('COST_SCOPE_UNCONFIRMED', ['costCoverage'], won('4000000')),
    )
    expect(result.alternativeResults[1]!.constraintResults[0]!.status).toBe('undetermined')
    expect(result.alternativeResults[1]!.totalCostScope).toBe('unknown')
    const direct = evaluateDecisionCase({ ...caseRevision, constraints: [budget] }, [
      makeAlternative(6),
      { ...makeAlternative(8, '4000000'), costCoverage: 'direct_only' },
    ])
    expect(direct.alternativeResults[1]!.constraintResults[0]!.status).toBe('undetermined')
    expect(direct.alternativeResults[1]!.totalCostScope).toBe('direct_only')
  })
  it('기준안 분모의 미확인·미완료는 후보를 exact 비교로 표시하지 않는다', () => {
    for (const outcome of [
      { status: 'unknown' as const, reasonCode: 'BASELINE_OUTCOME_UNCONFIRMED' },
      { ...makeAlternative(6).outcome, cohortComplete: false },
    ]) {
      const result = evaluateDecisionCase(caseRevision, [
        { ...makeAlternative(6), outcome },
        makeAlternative(8),
      ])
      expect(result.alternativeResults[1]!.comparability.status).toBe('unknown')
      expect(result.alternativeResults[1]!.claimEligibility.directCostComparison).toBe(false)
    }
  })
  it('기준안 비용 미확인은 완전한 직접비 비교나 완전 평가로 표시하지 않는다', () => {
    const baseline = makeAlternative(6)
    const component = baseline.components[0]!
    const result = evaluateDecisionCase(caseRevision, [
      {
        ...baseline,
        components: [
          {
            ...component,
            costLines: [
              { ...component.costLines[0]!, cost: unknownCost('BASELINE_COST_UNCONFIRMED', []) },
            ],
          },
        ],
      },
      makeAlternative(8),
    ])
    expect(result.alternativeResults[0]!.completeness.status).toBe('partial')
    expect(result.alternativeResults[1]!.claimEligibility.directCostComparison).toBe(false)
  })
  it('혼합 대안의 독립 원천 비용 800만 원과 공수 120시간을 분으로 합산한다', () => {
    const alternative = makeAlternative(8, '5000000')
    const component = alternative.components[0]!
    const result = evaluateDecisionCase(caseRevision, [
      makeAlternative(6),
      {
        ...alternative,
        changeType: 'hybrid',
        components: [
          { ...component, humanMinutes: '4800' },
          {
            ...component,
            id: uid(120),
            humanMinutes: '2400',
            costLines: [
              {
                ...component.costLines[0]!,
                id: uid(121),
                economicEventId: uid(122),
                sourceLineKey: 'shared-foundation',
                cost: calculatedCost(won('3000000')),
              },
            ],
          },
        ],
      },
    ])
    expect(result.alternativeResults[1]!.totalCost).toEqual(calculatedCost(won('8000000')))
    expect(result.alternativeResults[1]!.humanMinutes?.toString()).toBe('7200')
  })
  it('같은 정의의 결과 원가와 고정 manifest를 반환하고 선택 사건을 만들지 않는다', () => {
    const result = evaluateDecisionCase(caseRevision, [
      makeAlternative(6),
      makeAlternative(8, '11000000'),
    ])
    expect(result.alternativeResults[0]!.unitCost).toEqual(calculatedCost(won('1000')))
    expect(result.inputManifest.caseRevisionId).toBe(uid(4))
    expect(result.inputManifest.alternativeRevisions.map((ref) => ref.id)).toEqual([uid(6), uid(8)])
    expect('selectedAlternativeRevisionId' in result).toBe(false)
    expect(result.syntheticDependency).toBe(true)
  })
  it('기간·정의·모집단이 다른 후보는 제한을 표시하고 전체 우열을 생성하지 않는다', () => {
    const second = makeAlternative(8)
    const result = evaluateDecisionCase(caseRevision, [
      makeAlternative(6),
      {
        ...second,
        outcomeDefinitionRevisionId: uid(99),
        outcome: { ...second.outcome, definitionRevisionId: uid(99) },
      },
    ])
    expect(result.alternativeResults[1]!.comparability.status).toBe('different')
    expect(result.alternativeResults[1]!.claimEligibility.directCostComparison).toBe(false)
    expect(result.alternativeResults[1]!.unitCost.status).toBe('unknown')
    expect(() =>
      evaluateDecisionCase(caseRevision, [makeAlternative(6), { ...second, currency: 'USD' }]),
    ).toThrow(InvalidInputError)
    const shifted = { ...decisionPeriod, end: '2026-11-01T00:00:00Z' }
    const shiftedAlt = {
      ...second,
      period: shifted,
      outcome:
        second.outcome.status === 'calculated'
          ? { ...second.outcome, quantity: { ...second.outcome.quantity, period: shifted } }
          : second.outcome,
      components: second.components.map((component) => ({
        ...component,
        period: shifted,
        costLines: component.costLines.map((line) => ({ ...line, period: shifted })),
      })),
    }
    expect(
      evaluateDecisionCase(caseRevision, [makeAlternative(6), shiftedAlt]).alternativeResults[1]!
        .comparability.status,
    ).toBe('different')
  })
  it('미확인 비용은 부분합을 보존하고 보류 신규 지출 0을 전체 원가 0으로 바꾸지 않는다', () => {
    const alternative = makeAlternative(8)
    const component = alternative.components[0]!
    const result = evaluateDecisionCase(caseRevision, [
      makeAlternative(6),
      {
        ...alternative,
        changeType: 'defer',
        costCoverage: 'unknown',
        components: [
          {
            ...component,
            costLines: [
              {
                ...component.costLines[0]!,
                cost: unknownCost('OPERATING_COST_MISSING', ['labor'], won('220000')),
              },
              {
                ...component.costLines[0]!,
                id: uid(99),
                economicEventId: uid(98),
                recognitionBasis: 'cash',
                cost: calculatedCost(won('0')),
              },
            ],
          },
        ],
      },
    ])
    expect(result.alternativeResults[1]!.costs.period_cost).toEqual(
      unknownCost('OPERATING_COST_MISSING', ['labor'], won('220000')),
    )
    expect(result.alternativeResults[1]!.costs.cash).toEqual(calculatedCost(won('0')))
    expect(result.alternativeResults[1]!.claimEligibility.fullTca).toBe(false)
  })
  it('분모 0·미입수·미완료는 실제 비용 0과 구분한다', () => {
    for (const outcome of [
      { status: 'unknown' as const, reasonCode: 'OUTCOME_UNCONFIRMED' },
      { ...makeAlternative(8).outcome, cohortComplete: false },
      {
        ...makeAlternative(8).outcome,
        quantity: {
          value: '0',
          unit: 'item' as const,
          period: decisionPeriod,
          populationId: 'completed-inquiries',
        },
      },
    ]) {
      expect(
        evaluateDecisionCase(caseRevision, [makeAlternative(6), { ...makeAlternative(8), outcome }])
          .alternativeResults[1]!.unitCost.status,
      ).toBe('unknown')
    }
  })

  it('같은 결과 정의도 모집단이 다르면 단가 비교를 제한한다', () => {
    const alternative = makeAlternative(8)
    const result = evaluateDecisionCase(caseRevision, [
      makeAlternative(6),
      {
        ...alternative,
        outcome: {
          ...alternative.outcome,
          quantity: { ...alternative.outcome.quantity, populationId: 'other-cohort' },
        },
      },
    ])
    expect(result.alternativeResults[1]!.comparability.differences).toContain(
      'DENOMINATOR_DIFFERENT',
    )
    expect(result.alternativeResults[1]!.unitCost.status).toBe('unknown')
  })

  it('필수 품질 제약의 미확인은 충족이나 완전 평가로 표시하지 않는다', () => {
    const result = evaluateDecisionCase(
      {
        ...caseRevision,
        constraints: [
          { id: uid(130), kind: 'quality', operator: 'gte', threshold: '0.9', required: true },
        ],
      },
      [makeAlternative(6), { ...makeAlternative(8), qualityRatio: null }],
    )
    expect(result.alternativeResults[1]!.constraintResults[0]!.status).toBe('undetermined')
    expect(result.alternativeResults[1]!.completeness.status).toBe('partial')
  })

  it('실제 0 비용과 양의 완결 분모는 결과 원가 0을 보존한다', () => {
    expect(
      evaluateDecisionCase(caseRevision, [makeAlternative(6), makeAlternative(8, '0')])
        .alternativeResults[1]!.unitCost,
    ).toEqual(calculatedCost(won('0')))
  })
})
