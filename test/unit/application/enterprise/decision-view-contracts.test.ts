import { describe, expect, it } from 'vitest'
import {
  decisionAlternativeView,
  decisionComparisonScope,
  decisionCostMetric,
  tcaRecognitionBasis,
} from '@/application/enterprise/mappers/decision-views'
import { DECISION_VIEW_TEMPLATES } from '@/application/enterprise/dtos/decision-views'
import { evaluateDecisionCase } from '@/domain/enterprise/decision-evaluation'
import { calculatedCost, notApplicableCost, unknownCost } from '@/domain/value-objects/cost-value'
import { caseRevision, makeAlternative, uid, won } from '../../domain/enterprise/decision-fixtures'

const provenance = {
  estimated: false,
  syntheticDependency: true,
  sourceRefs: makeAlternative(6).evidence,
}
const basis = {
  currency: 'KRW',
  recognitionBasis: 'period_cost' as const,
  quantityUnit: 'item' as const,
}

describe('의사결정 화면의 공통 값 계약', () => {
  it('큰 Decimal 금액을 JSON 왕복에서도 정확하게 유지한다', () => {
    const amount = '9007199254740993.123456789012'
    const metric = decisionCostMetric(calculatedCost(won(amount)), basis, provenance)
    expect(JSON.parse(JSON.stringify(metric))).toEqual(metric)
    expect(metric).toMatchObject({ state: 'known', value: amount, currency: 'KRW' })
  })

  it('미확인 금액은0으로 바꾸지 않고 알려진 부분합과 누락 이유를 보존한다', () => {
    expect(
      decisionCostMetric(unknownCost('LABOR_UNKNOWN', ['labor'], won('123')), basis, provenance),
    ).toMatchObject({
      state: 'unknown',
      value: null,
      knownPartial: '123',
      reasonCode: 'LABOR_UNKNOWN',
      missingFields: ['labor'],
    })
    expect(
      decisionCostMetric(unknownCost('NO_COST', ['cost']), basis, provenance),
    ).not.toHaveProperty('knownPartial')
  })

  it('적용 불가와 근거가 있는0원을 구분한다', () => {
    expect(
      decisionCostMetric(notApplicableCost('NOT_APPLICABLE'), basis, provenance),
    ).toMatchObject({ state: 'not_applicable', value: null, reasonCode: 'NOT_APPLICABLE' })
    expect(decisionCostMetric(calculatedCost(won('0')), basis, provenance)).toMatchObject({
      state: 'known',
      value: '0',
    })
  })

  it('추정은 별도 표시 상태이며 기존 CostValue를 변경하지 않는다', () => {
    const cost = calculatedCost(won('100'))
    expect(decisionCostMetric(cost, basis, { ...provenance, estimated: true })).toMatchObject({
      state: 'estimated',
      value: '100',
      syntheticDependency: true,
    })
    expect(cost.status).toBe('calculated')
  })

  it('직접 합성 근거는 상위 표시가 누락돼도 합성 의존을 유지한다', () => {
    expect(
      decisionCostMetric(calculatedCost(won('1')), basis, {
        ...provenance,
        syntheticDependency: false,
      }).syntheticDependency,
    ).toBe(true)
  })

  it('음수 credit과 직접·간접 합성 의존을 보존한다', () => {
    const metric = decisionCostMetric(calculatedCost(won('-1.25')), basis, {
      ...provenance,
      sourceRefs: [
        {
          scope: 'public',
          dataType: 'official_price',
          revisionId: 'public-price-v1',
          applicabilityRevisionId: 'price-policy-v1',
        },
      ],
    })
    expect(metric.value).toBe('-1.25')
    expect(metric.syntheticDependency).toBe(true)
  })

  it('원통화와 표시 통화가 다르면 환산 없이 값을 표시하지 않는다', () => {
    expect(() =>
      decisionCostMetric(calculatedCost(won('100')), { ...basis, currency: 'USD' }, provenance),
    ).toThrow()
    expect(() =>
      decisionCostMetric(
        unknownCost('PARTIAL', ['cost'], won('100')),
        { ...basis, currency: 'USD' },
        provenance,
      ),
    ).toThrow()
  })

  it.each([
    ['cash', 'nominal_cash'],
    ['period_cost', 'period_cost'],
    ['commitment', null],
    ['incremental', null],
    ['avoidable', null],
  ] as const)('비용 기준 %s의 TCA 대응을 명시한다', (input, expected) => {
    expect(tcaRecognitionBasis(input)).toBe(expected)
  })

  it('화면 템플릿은 기존 decisionType을 사용한다', () => {
    expect(DECISION_VIEW_TEMPLATES.adoption).toBe('investment')
    expect(new Set(Object.values(DECISION_VIEW_TEMPLATES))).toEqual(
      new Set([
        'operating_model',
        'provider',
        'resource',
        'contract',
        'portfolio',
        'demand',
        'investment',
        'termination',
      ]),
    )
  })
})

describe('같은 평가를 표시하는 비교 계약', () => {
  it('비교 범위는 고정 안건과 결과 정의를 보존한다', () => {
    expect(decisionComparisonScope(caseRevision, makeAlternative(6))).toEqual({
      period: caseRevision.period,
      currency: 'KRW',
      recognitionBasis: 'period_cost',
      quantityUnit: 'item',
      populationId: 'completed-inquiries',
      outcomeDefinitionRevisionId: uid(20),
      requirementRevisionId: uid(21),
      costBoundaryRevisionId: uid(22),
    })
  })

  it('다른 안건의 대안으로 비교 범위를 조립하지 않는다', () => {
    expect(() =>
      decisionComparisonScope(caseRevision, { ...makeAlternative(6), caseRevisionId: uid(999) }),
    ).toThrow()
  })

  it.each(['period', 'denominator'] as const)(
    '%s가 다른 대안은 전체 순위를 허용하지 않는다',
    (difference) => {
      const alternative = makeAlternative(8)
      const otherPeriod = { ...alternative.period, end: '2026-10-02T00:00:00Z' }
      const changed =
        difference === 'period'
          ? {
              ...alternative,
              period: otherPeriod,
              outcome: {
                ...alternative.outcome,
                quantity: { ...alternative.outcome.quantity, period: otherPeriod },
              },
            }
          : {
              ...alternative,
              outcome: {
                ...alternative.outcome,
                quantity: { ...alternative.outcome.quantity, populationId: 'different-cohort' },
              },
            }
      const result = evaluateDecisionCase(caseRevision, [makeAlternative(6), changed])
        .alternativeResults[1]!
      const view = decisionAlternativeView(result, basis, provenance)
      expect(view.comparability.status).toBe('different')
      expect(view.fullTcaRankingAllowed).toBe(false)
      expect(view.allowedConclusions).not.toContain('cost_comparison')
    },
  )

  it('분모0과 품질 미확인은 값0 또는 품질 통과가 아니다', () => {
    const alternative = makeAlternative(8)
    const input = {
      ...caseRevision,
      constraints: [
        {
          id: uid(900),
          kind: 'quality' as const,
          threshold: '0.95',
          operator: 'gte' as const,
          required: true,
        },
      ],
    }
    const result = evaluateDecisionCase(input, [
      makeAlternative(6),
      {
        ...alternative,
        qualityRatio: null,
        outcome: {
          ...alternative.outcome,
          quantity: { ...alternative.outcome.quantity, value: '0' },
        },
      },
    ]).alternativeResults[1]!
    const view = decisionAlternativeView(result, basis, provenance)
    expect(view.unitCost).toMatchObject({
      state: 'unknown',
      value: null,
      reasonCode: 'ZERO_OUTCOME_DENOMINATOR',
    })
    expect(view.constraintResults).toEqual([
      { constraintId: uid(900), status: 'undetermined', required: true },
    ])
    expect(view.allowedConclusions).not.toContain('quality_pass')
  })

  it('일부 비용만 알려진 대안은 부분합을 보존하고 전체 순위에서 제외한다', () => {
    const result = evaluateDecisionCase(caseRevision, [
      makeAlternative(6),
      {
        ...makeAlternative(8),
        missingCostFields: ['energy'],
      },
    ]).alternativeResults[1]!
    const view = decisionAlternativeView(result, basis, provenance)
    expect(view.totalCost).toMatchObject({ state: 'unknown', knownPartial: '10000000' })
    expect(view.fullTcaRankingAllowed).toBe(false)
    expect(JSON.parse(JSON.stringify(view))).toEqual(view)
  })

  it('결과당 비용의 표시 단위에 분모를 포함한다', () => {
    const result = evaluateDecisionCase(caseRevision, [makeAlternative(6), makeAlternative(8)])
      .alternativeResults[0]!
    expect(decisionAlternativeView(result, basis, provenance).unitCost).toMatchObject({
      value: '1000',
      currency: 'KRW',
      unit: 'KRW/item',
    })
    expect(() =>
      decisionAlternativeView(result, { ...basis, quantityUnit: null }, provenance),
    ).toThrow()
  })
})
