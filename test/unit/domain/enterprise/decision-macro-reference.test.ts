import { describe, expect, it } from 'vitest'
import {
  applyMacroCostIndex,
  evaluateMacroInvestment,
  type MacroDiscountReference,
} from '@/domain/enterprise/decision-macro-reference'
import type { InvestmentCashFlowInput } from '@/domain/enterprise/investment-cash-flow'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { referencePeriod } from '../../../support/labor-and-fx'
const scope = { organizationId: '00000000-0000-4000-8000-000000000001', dataMode: 'demo' as const }
const revision = {
  entityId: '00000000-0000-4000-8000-000000000002',
  revisionId: '00000000-0000-4000-8000-000000000003',
}
const reference: MacroDiscountReference = {
  id: 'discount-scenario-1',
  contentHash: 'a'.repeat(64),
  sourceRef: 'synthetic://discount/1',
  sourcePeriod: referencePeriod,
  purpose: 'discount_rate',
  unit: 'fraction',
  rate: '0.1',
  rateBasis: 'nominal',
  periodUnit: 'year',
  currency: 'KRW',
  adoptionReason: '가상 투자 비교의 연 할인율입니다.',
  syntheticDependency: true,
}
function investment(): InvestmentCashFlowInput {
  return {
    ...scope,
    currency: 'KRW',
    baselineRevision: revision,
    reviewPeriod: { start: '2026-01-01T00:00:00Z', end: '2029-01-01T00:00:00Z', timeZone: 'UTC' },
    cashBasis: 'nominal',
    rateBasis: 'nominal',
    operatingCostsIncluded: true,
    policy: { kind: 'periodic_discrete', version: 1, rate: null, allowNegativeRate: false },
    flows: [
      ['initial', '2026-01-01T00:00:00Z', '-10000000', 0],
      ['one', '2027-01-01T00:00:00Z', '6000000', 1],
      ['two', '2028-01-01T00:00:00Z', '6000000', 2],
    ].map(([id, at, amount, periodIndex]) => ({
      ...scope,
      id: String(id),
      at: String(at),
      amount: Money.of(Decimal.parse(String(amount)), 'KRW'),
      periodIndex: Number(periodIndex),
      kind: 'operating_net',
      paymentStatus: 'due',
      confidence: 'hypothesis',
      originRevision: revision,
      evidence: [
        {
          scope: 'public',
          dataType: 'synthetic_fixture',
          revisionId: 'cash-fixture-v1',
          applicabilityRevisionId: 'case-v1',
        },
      ],
    })),
  }
}
describe('거시 참조와 할인 가정의 목적', () => {
  it('선택한 연 할인 가정을 기존 현금흐름 엔진에 연결하고 기준 개정을 보존합니다', () => {
    const result = evaluateMacroInvestment(investment(), reference, 'year')
    expect(result.result.npv).toMatchObject({
      status: 'calculated',
      value: Money.of(Decimal.parse('413223.140495867769'), 'KRW'),
    })
    expect(result.reference?.id).toBe('discount-scenario-1')
    expect(result.reference?.sourcePeriod).toEqual(referencePeriod)
    expect(result.inputManifest.discountReference?.contentHash).toBe('a'.repeat(64))
    expect(result.companyDemandConfirmed).toBe(false)
  })
  it('명목 현금에 실질 할인율이나 다른 통화·주기를 적용하지 않습니다', () => {
    for (const changed of [
      { ...reference, rateBasis: 'real' as const },
      { ...reference, currency: 'USD' },
      { ...reference, periodUnit: 'month' as const },
    ])
      expect(() => evaluateMacroInvestment(investment(), changed, 'year')).toThrow()
  })
  it('할인 자료가 없으면 현금 일정은 보존하고 NPV만 미산정으로 둡니다', () => {
    const result = evaluateMacroInvestment(investment(), null, 'year')
    expect(result.result.npv.status).toBe('unknown')
    expect(result.result.cashTotal.amount.toString()).toBe('2000000')
  })
  it('customer 모드의 합성 현금 fixture도 실제 현금 검증으로 표시하지 않습니다', () => {
    const source = investment()
    const result = evaluateMacroInvestment(
      {
        ...source,
        dataMode: 'customer',
        flows: source.flows.map((flow) => ({ ...flow, dataMode: 'customer' })),
      },
      null,
      'year',
    )
    expect(result.syntheticDependency).toBe(true)
  })
  it('같은 지수·기준연도·조정 방식의 지수 비율만 비용에 적용합니다', () => {
    const from = {
      id: 'index-a',
      contentHash: 'b'.repeat(64),
      sourceRef: 'synthetic://index/a',
      sourcePeriod: referencePeriod,
      seriesId: 'fixture-cpi',
      unit: 'index' as const,
      kind: 'consumer_price' as const,
      baseYear: 2020,
      adjustment: 'unadjusted' as const,
      value: '100',
      syntheticDependency: true,
    }
    const to = { ...from, id: 'index-b', contentHash: 'c'.repeat(64), value: '105' }
    const result = applyMacroCostIndex({
      amount: '1000',
      currency: 'KRW',
      from,
      to,
      purpose: 'cost_escalation',
      syntheticDependency: true,
    })
    expect(result.cost).toMatchObject({
      status: 'calculated',
      value: Money.of(Decimal.parse('1050'), 'KRW'),
    })
    expect(result.companyDemandConfirmed).toBe(false)
    expect(() =>
      applyMacroCostIndex({
        amount: '1000',
        currency: 'KRW',
        from,
        to: { ...to, baseYear: 2025 },
        purpose: 'cost_escalation',
        syntheticDependency: true,
      }),
    ).toThrow()
    expect(() =>
      applyMacroCostIndex({
        amount: '1000',
        currency: 'KRW',
        from: { ...from, kind: 'economic_growth' },
        to: { ...to, kind: 'economic_growth' },
        purpose: 'cost_escalation',
        syntheticDependency: true,
      }),
    ).toThrow()
    expect(
      applyMacroCostIndex({
        amount: '1000',
        currency: 'KRW',
        from,
        to: { ...to, value: null },
        purpose: 'cost_escalation',
        syntheticDependency: true,
      }).cost.status,
    ).toBe('unknown')
  })
})
