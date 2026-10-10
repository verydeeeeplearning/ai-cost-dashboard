import { createHash } from 'node:crypto'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import type { DecisionDemandModel } from '@/domain/enterprise/decision-sensitivity-economics'
import type { InvestmentCashFlowInput } from '@/domain/enterprise/investment-cash-flow'
import { estimationPolicy, estimationScope } from './decision-estimation'
import { workInput } from '../unit/domain/enterprise/operating-fixtures'
import { uid } from '../unit/domain/enterprise/decision-fixtures'

export const sensitivityHasher = {
  sha256Hex: async (v: string) => createHash('sha256').update(v).digest('hex'),
}
export const sensitivityPeriod = {
  start: '2026-01-01T00:00:00Z',
  end: '2029-01-01T00:00:00Z',
  timeZone: 'UTC',
}
const won = (value: string) => Money.of(Decimal.parse(value), 'KRW')
export function sensitivityCash(initial: string, monthly: string): InvestmentCashFlowInput {
  const metadata = {
    ...estimationScope,
    kind: 'payment' as const,
    paymentStatus: 'due' as const,
    confidence: 'hypothesis' as const,
    originRevision: { entityId: uid(200), revisionId: uid(201) },
    evidence: [
      {
        scope: 'public' as const,
        dataType: 'synthetic_fixture' as const,
        revisionId: 'dwi20-oracle-v1',
        applicabilityRevisionId: 'dwi20-case-v1',
      },
    ],
  }
  return {
    ...estimationScope,
    currency: 'KRW',
    reviewPeriod: sensitivityPeriod,
    baselineRevision: metadata.originRevision,
    cashBasis: 'nominal',
    rateBasis: 'nominal',
    operatingCostsIncluded: true,
    policy: { kind: 'periodic_discrete', version: 1, rate: null, allowNegativeRate: false },
    flows: [
      {
        ...metadata,
        id: 'initial',
        at: sensitivityPeriod.start,
        amount: won(initial).times(Decimal.fromInteger(-1)),
      },
      ...Array.from({ length: 36 }, (_, i) => ({
        ...metadata,
        id: `month-${i}`,
        at: new Date(Date.UTC(2026, i, 15)).toISOString(),
        amount: won(monthly).times(Decimal.fromInteger(-1)),
      })),
    ],
  }
}
export function sensitivityAlternative(
  id: string,
  price: string,
  initial: string,
  monthly: string,
) {
  return {
    id,
    operating: {
      id,
      assumptions: {
        ...workInput,
        scope: estimationScope,
        demand: {
          ...workInput.demand,
          value: '3600000',
          unit: 'request' as const,
          populationId: 'support-requests',
          period: sensitivityPeriod,
        },
        baselineMinutesPerItem: '0',
        reviewMinutesPerItem: '0',
        acceptedAdjustmentMinutesPerItem: '0',
        fallbackMinutesPerItem: '0',
        acceptedFraction: '1',
        retryPolicy: { id: 'no-retry', maxAdditionalAttempts: 0, retryFraction: '0' },
        inputTokensPerCall: '1000000',
        outputTokensPerCall: '0',
        operationsMinutes: '0',
      },
      inputPricePerMillion: won(price),
      outputPricePerMillion: won('0'),
      humanPricePerMinute: won('0'),
      additionalCost: won('0'),
    },
    fixedCash: sensitivityCash(initial, monthly),
    capacity: 'not_applicable' as const,
  }
}
export function sensitivityModel(): DecisionDemandModel {
  const api = sensitivityAlternative('baseline', '70', '3000000', '1400000')
  return {
    ...estimationScope,
    syntheticDependency: true,
    axisUnit: 'requests_per_month',
    demandMultiplier: '36',
    template: {
      demand: api.operating.assumptions.demand,
      exchangeRate: '1',
      sourceCurrency: 'KRW',
      reportCurrency: 'KRW',
    },
    segments: [
      {
        id: 'original-capacity',
        min: '0',
        max: '150000',
        includeMin: true,
        includeMax: true,
        alternatives: [api, sensitivityAlternative('candidate', '20', '110000000', '4400000')],
      },
      {
        id: 'expanded-capacity',
        min: '150000',
        max: '220000',
        includeMin: false,
        includeMax: true,
        alternatives: [api, sensitivityAlternative('candidate', '20', '150000000', '5400000')],
      },
    ],
  }
}
export function sensitivityPolicy() {
  const original = estimationPolicy(),
    parameter = original.parameters[0]!
  return {
    ...original,
    period: sensitivityPeriod,
    parameters: [
      {
        ...parameter,
        unit: 'requests_per_month',
        values: { low: '100000', base: '150000', high: '150001' },
        validDomain: { min: '0', max: '220000' },
      },
      {
        ...parameter,
        id: 'fx',
        label: '환율',
        unit: 'KRW/KRW',
        values: { low: '1', base: '1', high: '1' },
        validDomain: { min: '1', max: '1' },
      },
    ],
    scenarios: original.scenarios.map((v) => ({
      ...v,
      selections: { ...v.selections, fx: 'base' as const },
    })),
  }
}
