import type { AlternativeRevision } from '@/domain/enterprise/alternative'
import type { DecisionCaseRevision } from '@/domain/enterprise/decision-case'
import { evaluateDecisionCase } from '@/domain/enterprise/decision-evaluation'
import {
  calculateAssistedOperatingTime,
  personMinutesToDisplayHours,
} from '@/domain/enterprise/operating-time'
import {
  cashTotalInPeriod,
  expenseToSignedCash,
  type CashEvent,
} from '@/domain/enterprise/contract-cash-schedule'
import { calculatedCost, unknownCost, type CostValue } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import type { EnterpriseCostValueDto } from './dtos/context'
import type { CashPlanScreenDto, OperationsScreenDto, ProductScreenDto } from './dtos/demo-screens'
import { demoScreenContext, createDemoService } from './demo-screen-data'

const uid = (id: number) => `33333333-3333-4333-8333-${String(id).padStart(12, '0')}`
const scope = { organizationId: uid(1), dataMode: 'demo' as const }
const quarter = { start: '2026-10-01T00:00:00Z', end: '2027-01-01T00:00:00Z', timeZone: 'UTC' }
const monthly = { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' }
const won = (value: string) => Money.of(Decimal.parse(value), 'KRW')
const metadata = (id: number) => ({
  id: uid(id),
  entityId: uid(id + 1000),
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: '0'.repeat(64),
  createdAt: '2026-10-07T00:00:00Z',
  createdBy: uid(2),
})
const moneyDto = (value: Money) => ({ amount: value.amount.toString(), currency: value.currency })
function costDto(cost: CostValue): EnterpriseCostValueDto {
  return cost.status === 'calculated'
    ? { status: 'calculated', value: moneyDto(cost.value) }
    : cost.status === 'unknown'
      ? {
          status: 'unknown',
          reasonCode: cost.reasonCode,
          missingFields: cost.missingFields,
          ...(cost.knownPartial ? { knownPartial: moneyDto(cost.knownPartial) } : {}),
        }
      : cost
}
function decision(amount: Money, full: boolean, quantity?: string) {
  const period = full ? monthly : quarter
  const target = {
    type: 'service' as const,
    ...scope,
    serviceId: uid(11),
    serviceRevisionId: uid(12),
  }
  const alternative: AlternativeRevision = {
    ...scope,
    ...metadata(21),
    caseRevisionId: uid(20),
    name: full ? '별도 고객 AI 상품 합성 조건' : 'B 직접 현금 합성 계획',
    changeType: 'human',
    period,
    currency: 'KRW',
    outcomeDefinitionRevisionId: full ? uid(31) : null,
    requirementRevisionId: full ? uid(32) : null,
    costCoverage: full ? 'full_tca' : 'unknown',
    missingCostFields: full ? [] : ['laborCost', 'periodCost', 'sharedAllocation'],
    qualityRatio: null,
    outcome: full
      ? {
          status: 'calculated',
          quantity: {
            value: quantity!,
            unit: 'item',
            period,
            populationId: 'demo-product-completed',
          },
          definitionRevisionId: uid(31),
          cohortComplete: true,
          measurementKind: 'completion',
          confidence: 'assumed',
        }
      : { status: 'unknown', reasonCode: 'OUTCOME_DEFINITION_UNCONFIRMED' },
    components: [
      {
        id: uid(41),
        target,
        execution: null,
        period,
        humanMinutes: full ? null : '4800',
        appliedEffectRefs: [],
        costLines: [
          {
            id: uid(51),
            economicEventId: uid(52),
            sourceLineKey: full ? 'demo-product-service-cost' : 'demo-b-direct-cash',
            recognitionBasis: full ? 'period_cost' : 'cash',
            period,
            inclusion: 'included',
            exclusionReason: null,
            includedInEconomicEventId: null,
            cost: calculatedCost(amount),
            provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
          },
        ],
      },
    ],
    assumptions: [{ field: 'scope', statement: '화면 설계에 확정된 별도 합성 범위입니다.' }],
    evidence: [
      {
        scope: 'public',
        dataType: 'synthetic_fixture',
        revisionId: full ? 'P-PRODUCT-r1' : 'B-CASH-r1',
        applicabilityRevisionId: 'enterprise-screens-v1',
      },
    ],
    syntheticDependency: true,
  }
  const caseRevision: DecisionCaseRevision = {
    ...scope,
    ...metadata(20),
    name: alternative.name,
    purpose: '별도 범위의 합성 계산',
    decisionType: 'operating_model',
    ownerRole: '업무 책임자',
    state: 'draft',
    targets: [target],
    baselineAlternativeRevisionId: alternative.id,
    alternativeRevisionIds: [alternative.id],
    period,
    currency: 'KRW',
    costBasis: full ? 'period_cost' : 'cash',
    outcomeDefinitionRevisionId: alternative.outcomeDefinitionRevisionId,
    requirementRevisionId: alternative.requirementRevisionId,
    costBoundaryRevisionId: full ? uid(33) : null,
    deadline: null,
    reviewPolicyRevisionId: null,
    constraints: [],
  }
  return evaluateDecisionCase(caseRevision, [alternative]).alternativeResults[0]!
}
export function createDemoCashPlan(): CashPlanScreenDto {
  const plans = [
    {
      month: '2026년 10월',
      at: '2026-10-01T00:00:00Z',
      amount: '3000000',
      detail: '초기 설정 2,000,000원 + 서비스 1,000,000원',
    },
    {
      month: '2026년 11월',
      at: '2026-11-01T00:00:00Z',
      amount: '1000000',
      detail: '서비스 이용료',
    },
    {
      month: '2026년 12월',
      at: '2026-12-01T00:00:00Z',
      amount: '1000000',
      detail: '서비스 이용료',
    },
  ]
  const events: CashEvent[] = plans.map((plan, index) => ({
    ...scope,
    id: `demo-b-payment-${index}`,
    at: plan.at,
    amount: expenseToSignedCash(won(plan.amount)),
    kind: 'payment',
    paymentStatus: 'due',
    confidence: 'hypothesis',
    originRevision: { entityId: uid(60), revisionId: uid(61) },
    evidence: [
      {
        scope: 'public',
        dataType: 'synthetic_fixture',
        revisionId: 'B-CASH-r1',
        applicabilityRevisionId: 'B-contract-hypothesis-r1',
      },
    ],
  }))
  const total = cashTotalInPeriod(scope, quarter, 'KRW', events).times(Decimal.fromInteger(-1)),
    result = decision(total, false),
    service = createDemoService()
  return {
    context: demoScreenContext('B 실증 비용 명세', '2026년 4분기 · B 직접 현금 계획', 'B-CASH'),
    directCash: moneyDto(total),
    sharedCash: service.sharedCash,
    humanHours: service.humanHours,
    totalCost: costDto(result.totalCost),
    unitCost: costDto(result.unitCost),
    periodCost: costDto(unknownCost('PERIOD_POLICY_UNCONFIRMED', ['recognitionPolicy'])),
    lines: [
      { name: '초기 설정', detail: '환경 구축 및 설정', cash: moneyDto(won('2000000')) },
      { name: 'Q4 서비스', detail: '2026년 10~12월 서비스 이용료', cash: moneyDto(won('3000000')) },
    ],
    schedule: plans.map((plan, index) => ({
      month: plan.month,
      detail: plan.detail,
      cash: moneyDto(events[index]!.amount.times(Decimal.fromInteger(-1))),
      signedCash: moneyDto(events[index]!.amount),
    })),
  }
}
export function createDemoOperations(
  values: {
    readonly inquiries?: string
    readonly retryPercent?: string
    readonly acceptancePercent?: string
    readonly operationsHours?: string
  } = {},
): OperationsScreenDto {
  const input = {
    scope,
    demand: {
      value: values.inquiries ?? '20000',
      unit: 'item' as const,
      period: monthly,
      populationId: 'demo-monthly-inquiries',
    },
    baselineMinutesPerItem: '8',
    reviewMinutesPerItem: '3',
    acceptedAdjustmentMinutesPerItem: '3',
    fallbackMinutesPerItem: '8',
    acceptedFraction: Decimal.parse(values.acceptancePercent ?? '70')
      .dividedBy(Decimal.fromInteger(100))
      .toString(),
    retryPolicy: {
      id: 'demo-retry-v1',
      maxAdditionalAttempts: 1,
      retryFraction: Decimal.parse(values.retryPercent ?? '10')
        .dividedBy(Decimal.fromInteger(100))
        .toString(),
    },
    inputTokensPerCall: '0',
    outputTokensPerCall: '0',
    operationsMinutes: Decimal.parse(values.operationsHours ?? '80')
      .times(Decimal.fromInteger(60))
      .toString(),
    appliedEffectRefs: [],
  }
  const result = calculateAssistedOperatingTime(input),
    adverse = calculateAssistedOperatingTime({ ...input, acceptedFraction: '0.6' })
  const hours = (value: Decimal) =>
    personMinutesToDisplayHours(value).toFixed(1).replace(/\.0$/, '')
  return {
    context: demoScreenContext(
      '문의 초안 업무 운영',
      '월간 문의 초안 운영 · 별도 범위',
      'OPS-MONTH',
    ),
    inquiries: input.demand.value,
    retryPercent: values.retryPercent ?? '10',
    acceptancePercent: values.acceptancePercent ?? '70',
    operationsHours: values.operationsHours ?? '80',
    calls: result.calls.toString(),
    baselineHours: hours(result.baselineMinutes),
    alternativeHours: hours(result.alternativeMinutes),
    netHours: hours(
      result.netMinutes.isNegative()
        ? result.netMinutes.times(Decimal.fromInteger(-1))
        : result.netMinutes,
    ),
    netDirection: result.netMinutes.isNegative()
      ? 'increased'
      : result.netMinutes.isPositive()
        ? 'released'
        : 'equal',
    adverseHours: hours(adverse.netMinutes.times(Decimal.fromInteger(-1))),
    acceptedItems: result.acceptedItems.toString(),
    fallbackItems: result.fallbackItems.toString(),
  }
}
export function createDemoProduct(
  values: { readonly price?: string; readonly quantity?: string; readonly totalCost?: string } = {},
): ProductScreenDto {
  const price = Decimal.parse(values.price ?? '600'),
    quantity = Decimal.parse(values.quantity ?? '30000'),
    totalCost = won(values.totalCost ?? '9000000')
  if (price.isNegative() || quantity.isNegative() || totalCost.isNegative())
    throw new Error('가격·완료 수·서비스 비용은 0 이상이어야 합니다.')
  const result = decision(totalCost, true, quantity.toString()),
    revenue = Money.of(price, 'KRW').times(quantity)
  if (result.totalCost.status !== 'calculated')
    throw new Error('합성 상품의 서비스 비용 원천이 필요합니다.')
  const serviceCost = result.totalCost.value
  return {
    context: demoScreenContext(
      'AI 상품 제공 조건',
      '고객 AI 상품 예시 · 별도 서비스 기간',
      'P-PRODUCT',
    ),
    price: price.toString(),
    quantity: quantity.toString(),
    totalCost: moneyDto(serviceCost),
    unitCost: costDto(
      quantity.isZero()
        ? unknownCost('ZERO_OUTCOME_DENOMINATOR', ['outcome.quantity'])
        : calculatedCost(serviceCost.dividedBy(quantity)),
    ),
    revenue: moneyDto(revenue),
    difference: moneyDto(revenue.minus(serviceCost)),
  }
}
