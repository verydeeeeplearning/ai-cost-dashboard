import { describe, expect, it } from 'vitest'
import { evaluateDecisionWorkflow } from '@/domain/enterprise/decision-workflow-evaluation'
import { evaluateCostLedger } from '@/domain/tca/cost-ledger'
import { unknownCost } from '@/domain/value-objects/cost-value'
import { fixture } from '../tca/ledger-fixture'
import { caseRevision, decisionScope, makeAlternative, uid } from './decision-fixtures'

function input() {
  const alternatives = [makeAlternative(6), makeAlternative(8)]
  const costs = alternatives.map((alternative, index) => {
    const data = fixture()
    const boundary = {
      ...data.boundary,
      ...decisionScope,
      id: uid(300 + index),
      period: caseRevision.period,
      target: { type: 'service' as const, serviceId: uid(1), serviceRevisionId: uid(2) },
    }
    const ledger = {
      ...data.ledger,
      ...decisionScope,
      boundaryRevisionId: boundary.id,
      lines: data.ledger.lines.map((line) => ({
        ...line,
        ...decisionScope,
        boundaryRevisionId: boundary.id,
        servicePeriod: caseRevision.period,
        cashDate: caseRevision.period.start,
        recognitionPolicy: 'as_reported' as const,
      })),
    }
    return {
      alternativeRevisionId: alternative.id,
      boundary,
      ledger,
      result: evaluateCostLedger(boundary, ledger),
      outcome: alternative.outcome,
    }
  })
  return { caseRevision, alternatives, costs }
}
describe('저장 TCA 결과를 쓰는 공통 안건 평가', () => {
  it('대안의 수기 비용 대신 같은 범위의 고정 원장 합계를 비교한다', () => {
    const data = input()
    const result = evaluateDecisionWorkflow(data)
    expect(result.alternativeResults[0]?.costs.period_cost).toEqual(data.costs[0]!.result.total)
    expect(result.alternativeResults[0]?.costs.cash.status).toBe('unknown')
    expect(result.alternativeResults[0]?.costs.commitment.status).toBe('unknown')
    expect(result.alternativeResults[0]?.claimEligibility.fullTca).toBe(true)
    expect(result.fullTcaRanking).toEqual([[uid(6), uid(8)]])
    expect(result.syntheticDependency).toBe(true)
    expect(data.alternatives[0]?.components[0]?.costLines[0]?.cost).not.toEqual(
      data.costs[0]!.result.total,
    )
  })
  it('필수 비용 범주가 미확인이면 부분합을 보존하고 전체 순위를 만들지 않는다', () => {
    const data = input(),
      cost = data.costs[1]!
    cost.ledger.lines = cost.ledger.lines.map((row) =>
      row.sourceLineKey === 'labor'
        ? { ...row, originalAmount: unknownCost('LABOR_UNCONFIRMED', ['labor']) }
        : row,
    )
    cost.result = evaluateCostLedger(cost.boundary, cost.ledger)
    const result = evaluateDecisionWorkflow(data)
    expect(result.alternativeResults[1]?.totalCost).toMatchObject({
      status: 'unknown',
      knownPartial: expect.anything(),
    })
    expect(result.fullTcaRanking).toBeNull()
  })
  it('현금만 확인된 원장을 기간 원가·약정·회피 가능 비용으로 바꾸지 않는다', () => {
    const data = input()
    const costs = data.costs.map((cost) => {
      const boundary = { ...cost.boundary, recognitionBasis: 'nominal_cash' as const }
      return { ...cost, boundary, result: evaluateCostLedger(boundary, cost.ledger) }
    })
    const result = evaluateDecisionWorkflow({
      ...data,
      caseRevision: { ...caseRevision, costBasis: 'cash' },
      costs,
    })
    expect(result.alternativeResults[0]?.costs.cash.status).toBe('calculated')
    expect(result.alternativeResults[0]?.costs.period_cost.status).toBe('unknown')
    expect(result.alternativeResults[0]?.claimEligibility.fullTca).toBe(false)
    expect(result.fullTcaRanking).toBeNull()
  })
  it('필수 품질이 미확인 또는 미달이면 비용이 낮아도 전체 우위를 선언하지 않는다', () => {
    const data = input()
    for (const qualityRatio of [null, '0.90']) {
      const result = evaluateDecisionWorkflow({
        ...data,
        caseRevision: {
          ...caseRevision,
          constraints: [
            { id: uid(900), kind: 'quality', operator: 'gte', threshold: '0.95', required: true },
          ],
        },
        alternatives: data.alternatives.map((a, index) =>
          index === 1 ? { ...a, qualityRatio } : a,
        ),
      })
      expect(result.alternativeResults[1]?.claimEligibility.fullTca).toBe(false)
      expect(result.fullTcaRanking).toBeNull()
    }
  })
  it('세금·비용 포함 범위 차이를 비교 제한으로 반환한다', () => {
    const data = input()
    data.costs[1]!.boundary.taxPolicy = 'exclude'
    const result = evaluateDecisionWorkflow(data)
    expect(result.alternativeResults[1]?.comparability).toMatchObject({
      status: 'different',
      differences: expect.arrayContaining(['TCA_BOUNDARY_SCOPE_DIFFERENT']),
    })
    expect(result.fullTcaRanking).toBeNull()
  })
  it('중복 인식 기준·다른 업무·기간의 원장을 거부한다', () => {
    const data = input()
    expect(() =>
      evaluateDecisionWorkflow({ ...data, costs: [...data.costs, data.costs[0]!] }),
    ).toThrow()
    expect(() =>
      evaluateDecisionWorkflow({
        ...data,
        costs: [
          {
            ...data.costs[0]!,
            boundary: {
              ...data.costs[0]!.boundary,
              target: { type: 'service', serviceId: uid(88), serviceRevisionId: uid(89) },
            },
          },
        ],
      }),
    ).toThrow()
    expect(() =>
      evaluateDecisionWorkflow({
        ...data,
        costs: [
          {
            ...data.costs[0]!,
            boundary: {
              ...data.costs[0]!.boundary,
              period: { ...caseRevision.period, end: '2026-11-01T00:00:00Z' },
            },
          },
        ],
      }),
    ).toThrow()
  })
  it('저장 결과가 없는 대안은 수기 금액으로 대체하지 않는다', () => {
    const data = input(),
      result = evaluateDecisionWorkflow({ ...data, costs: [] })
    expect(result.alternativeResults.every((a) => a.totalCost.status === 'unknown')).toBe(true)
    expect(result.fullTcaRanking).toBeNull()
  })
  it('결과 수량이 다르거나 0이면 총액으로 전체 우위를 매기지 않는다', () => {
    for (const value of ['0', '100']) {
      const data = input()
      data.costs[1]!.outcome = {
        ...data.costs[1]!.outcome,
        quantity: { ...data.costs[1]!.outcome.quantity, value },
      }
      const result = evaluateDecisionWorkflow(data)
      expect(result.fullTcaRanking).toBeNull()
      expect(result.alternativeResults[1]?.comparability.differences).toContain(
        'DENOMINATOR_QUANTITY_DIFFERENT',
      )
    }
  })
  it('두 대안의 결과 수량이 모두 0이어도 전체 순위를 만들지 않는다', () => {
    const data = input()
    const costs = data.costs.map((cost) => ({
      ...cost,
      outcome: { ...cost.outcome, quantity: { ...cost.outcome.quantity, value: '0' } },
    }))
    const result = evaluateDecisionWorkflow({ ...data, costs })
    expect(result.fullTcaRanking).toBeNull()
  })
})
