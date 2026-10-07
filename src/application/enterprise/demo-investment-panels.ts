import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { capitalPeriodCost, type CapitalPlan } from '@/domain/enterprise/capital-plan'
import { capitalCashSchedule } from '@/domain/enterprise/capital-cash-schedule'
import { recognizeContractPrepayment } from '@/domain/enterprise/contract-consumption'
import { evaluateInvestmentCashFlow } from '@/domain/enterprise/investment-cash-flow'
import { allocateResourceCost } from '@/domain/enterprise/resource-allocation'
import type { CashEvent } from '@/domain/enterprise/contract-cash-schedule'
import type { DemoInvestmentPanelsDto } from './dtos/demo-investment-panels'
const uid = (n: number) => `77777777-7777-4777-8777-${String(n).padStart(12, '0')}`
const scope = { organizationId: uid(1), dataMode: 'demo' as const },
  revision = { entityId: uid(2), revisionId: uid(3) },
  evidence = [
    {
      scope: 'public' as const,
      dataType: 'synthetic_fixture' as const,
      revisionId: 'DEMO-FINANCE-r1',
      applicabilityRevisionId: 'separate-demo-finance-scope',
    },
  ],
  period = { start: '2026-01-01T00:00:00Z', end: '2027-01-01T00:00:00Z', timeZone: 'UTC' }
const won = (value: string) => Money.of(Decimal.parse(value), 'KRW')
const metadata = {
  ...scope,
  kind: 'payment' as const,
  paymentStatus: 'due' as const,
  confidence: 'hypothesis' as const,
  originRevision: revision,
  evidence,
}
export function createDemoInvestmentPanels(): DemoInvestmentPanelsDto {
  const prepaid = recognizeContractPrepayment({
    ...scope,
    contractRevision: revision,
    confidence: 'hypothesis',
    evidence,
    servicePeriod: period,
    prepaid: won('24000000'),
    serviceMonths: 12,
    elapsedMonths: 3,
    futurePayments: [],
    asOf: '2026-04-01T00:00:00Z',
    refund: { kind: 'non_refundable' },
  })
  const purchase: CapitalPlan = {
    ...scope,
    revision,
    confidence: 'hypothesis',
    evidence,
    startsAt: period.start,
    kind: 'purchase',
    purchasePrice: won('12000000'),
    lifeMonths: 36,
    residualValue: won('2400000'),
    monthlyOperatingCost: won('400000'),
  }
  const operating: CashEvent[] = Array.from({ length: 12 }, (_, index) => ({
    ...metadata,
    id: `operating-${index}`,
    at: `2026-${String(index + 1).padStart(2, '0')}-01T00:00:00Z`,
    amount: won('-400000'),
  }))
  const purchaseCost = capitalPeriodCost(purchase, 12),
    purchaseCash = capitalCashSchedule(purchase, period, operating),
    leaseCost = capitalPeriodCost(
      {
        ...scope,
        revision,
        confidence: 'hypothesis',
        evidence,
        startsAt: period.start,
        kind: 'lease',
        monthlyRent: won('400000'),
        monthlyOperatingCost: won('400000'),
      },
      12,
    )
  const result = evaluateInvestmentCashFlow({
    ...scope,
    currency: 'KRW',
    reviewPeriod: { ...period, end: '2029-01-01T00:00:00Z' },
    baselineRevision: revision,
    cashBasis: 'nominal',
    rateBasis: 'nominal',
    operatingCostsIncluded: true,
    policy: { kind: 'periodic_discrete', version: 1, rate: '0.1', allowNegativeRate: false },
    flows: [
      ['-10000000', '2026-01-01T00:00:00Z'],
      ['6000000', '2027-01-01T00:00:00Z'],
      ['6000000', '2028-01-01T00:00:00Z'],
    ].map(([value, at], index) => ({
      ...metadata,
      id: `discount-${index}`,
      kind: 'operating_net',
      at: at!,
      amount: won(value!),
      periodIndex: index,
    })),
  })
  const allocation = allocateResourceCost(
    won('3000000'),
    [
      { id: uid(10), weight: '0.6' },
      { id: uid(11), weight: '0.3' },
    ],
    { kind: 'fixed_ratio', minorUnit: '1' },
  )
  return {
    prepayment: {
      monthly: prepaid.monthlyRecognition[0]!.amount.toString(),
      unused: prepaid.unused.amount.toString(),
      futurePayments: prepaid.futurePayments.amount.toString(),
      refundable:
        prepaid.refundable.status === 'calculated'
          ? prepaid.refundable.value.amount.toString()
          : '미확인',
    },
    capital: {
      purchaseCost:
        purchaseCost.status === 'calculated' ? purchaseCost.value.amount.toString() : '미확인',
      purchaseCash: purchaseCash.outflow.amount.toString(),
      leaseCost: leaseCost.status === 'calculated' ? leaseCost.value.amount.toString() : '미확인',
    },
    discount: {
      npv: result.npv.status === 'calculated' ? result.npv.value.amount.toString() : '미확인',
      cashTotal: result.cashTotal.amount.toString(),
      paybackAt: result.paybackAt,
    },
    allocation: {
      total: allocation.total.amount.toString(),
      first: allocation.allocations[0]!.amount.amount.toString(),
      second: allocation.allocations[1]!.amount.amount.toString(),
      unallocated: allocation.unallocated.amount.toString(),
    },
  }
}
