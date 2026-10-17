import { expect, it } from 'vitest'
import { projectFixedMacroInvestment } from '@/application/enterprise/project-fixed-macro-investment'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import type { InvestmentCashFlowInput } from '@/domain/enterprise/investment-cash-flow'
const scope = { organizationId: '00000000-0000-4000-8000-000000000001', dataMode: 'demo' as const }
const revision = {
  entityId: '00000000-0000-4000-8000-000000000002',
  revisionId: '00000000-0000-4000-8000-000000000003',
}
const period = { start: '2026-01-01T00:00:00Z', end: '2028-01-01T00:00:00Z', timeZone: 'UTC' }
function input(): InvestmentCashFlowInput {
  return {
    ...scope,
    currency: 'KRW',
    reviewPeriod: period,
    baselineRevision: revision,
    cashBasis: 'nominal',
    rateBasis: 'nominal',
    operatingCostsIncluded: true,
    policy: {
      version: 1,
      kind: 'dated_effective_annual',
      rate: null,
      allowNegativeRate: false,
      originDate: '2026-01-01',
      dayCount: 'actual_365_fixed',
      timeZone: 'UTC',
    },
    flows: [
      ['initial', '2026-01-01T00:00:00Z', '-100'],
      ['net', '2027-01-01T00:00:00Z', '110'],
    ].map(([id, at, amount]) => ({
      ...scope,
      id: id!,
      at: at!,
      amount: Money.of(Decimal.parse(amount!), 'KRW'),
      kind: 'operating_net',
      paymentStatus: 'due',
      confidence: 'hypothesis',
      originRevision: revision,
      evidence: [
        {
          scope: 'public',
          dataType: 'synthetic_fixture',
          revisionId: 'cash-v1',
          applicabilityRevisionId: 'case-v1',
        },
      ],
    })),
  }
}
const reference = {
  id: 'fixed-ecos-20241128',
  contentHash: 'a'.repeat(64),
  sourceRef: 'https://ecos.bok.or.kr/',
  sourcePeriod: period,
  syntheticDependency: false,
  unit: 'fraction' as const,
  purpose: 'discount_rate' as const,
  rate: '0.03',
  rateBasis: 'nominal' as const,
  periodUnit: 'year' as const,
  currency: 'KRW',
  adoptionReason: '합성 회사의 명시한 과거금리 참고 정책입니다.',
}
it('연%를 명시 채택한 기존 연 할인 엔진에 연결하고 근거를 보존합니다', () => {
  const result = projectFixedMacroInvestment(input(), reference)
  expect(result.npv).toMatchObject({
    status: 'calculated',
    value: { amount: '6.796116504854', currency: 'KRW' },
  })
  expect(result.cashFlowReady).toBe(true)
})
it('기간 내 현금 없음·누락 운영범위·기존 할인율 충돌을 0 NPV로 채우지 않습니다', () => {
  for (const changed of [
    { ...input(), flows: [] },
    { ...input(), flows: input().flows.map((f) => ({ ...f, at: '2028-01-01T00:00:00Z' })) },
    { ...input(), operatingCostsIncluded: false },
    { ...input(), policy: { ...input().policy, rate: '0.1' } },
  ])
    expect(projectFixedMacroInvestment(changed, reference).npv.status).toBe('unknown')
})
