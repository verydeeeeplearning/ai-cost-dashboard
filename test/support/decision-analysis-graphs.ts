import {
  createDecisionCostGraphs,
  type DecisionCostGraphInput,
} from '@/application/enterprise/decision-cost-graphs'
import {
  DecisionDemandScenarioEvaluator,
  evaluateDecisionSensitivity,
} from '@/application/enterprise/use-cases/evaluate-decision-sensitivity'
import { sensitivityHasher, sensitivityModel, sensitivityPolicy } from './decision-sensitivity'

export function costGraphsInput(): DecisionCostGraphInput {
  const pin = {
    kind: 'input_snapshot' as const,
    id: 'analysis-snapshot-v1',
    payloadHash: 'a'.repeat(64),
  }
  const basis = {
    organizationId: sensitivityModel().organizationId,
    dataMode: 'demo' as const,
    serviceId: sensitivityModel().organizationId,
    period: { start: '2026-09-01T00:00:00Z', end: '2026-10-01T00:00:00Z', timeZone: 'UTC' },
    currency: 'KRW',
    recognitionBasis: 'period_cost' as const,
    scopeKey: 'direct_api',
  }
  return {
    before: basis,
    after: basis,
    periodPolicy: 'same_period',
    openingPins: [pin],
    closingPins: [pin],
    reconciliationPolicy: null,
    syntheticDependency: true,
    trend: [
      {
        ...basis,
        key: 'observed-partial',
        kind: 'observed',
        representation: 'invoiced_cost',
        coveredPeriod: { ...basis.period, end: '2026-09-15T00:00:00Z' },
        dataThrough: '2026-09-15T00:00:00Z',
        amount: '9007199254740993.125',
        complete: false,
        pins: [pin],
      },
      {
        ...basis,
        key: 'remaining-forecast',
        kind: 'forecast',
        representation: 'forecast',
        coveredPeriod: { ...basis.period, start: '2026-09-15T00:00:00Z' },
        dataThrough: null,
        amount: null,
        complete: false,
        pins: [pin],
      },
      {
        ...basis,
        key: 'budget',
        kind: 'budget',
        representation: 'budget',
        coveredPeriod: basis.period,
        dataThrough: null,
        amount: '0',
        complete: true,
        pins: [pin],
      },
    ],
    waterfall: {
      currency: 'KRW',
      opening: { amount: '9000000', complete: true },
      closing: { amount: '11000000', complete: true },
      groups: [
        {
          key: 'requests',
          fixedCost: '1000000',
          retryRepresentation: 'separate',
          cacheRepresentation: 'separate',
          models: [
            {
              key: 'a',
              inputTokensPerRequest: '1000000',
              outputTokensPerRequest: '0',
              inputPerMillion: '100000',
              outputPerMillion: null,
              cacheReadPerMillion: '0',
            },
            {
              key: 'b',
              inputTokensPerRequest: '1000000',
              outputTokensPerRequest: '0',
              inputPerMillion: '120000',
              outputPerMillion: null,
              cacheReadPerMillion: '0',
            },
          ],
          before: {
            requests: '80',
            modelShares: { a: '1', b: '0' },
            retryRequests: { a: '0', b: '0' },
            cachedInputTokens: { a: '0', b: '0' },
          },
          after: {
            requests: '100',
            modelShares: { a: '0.8', b: '0.2' },
            retryRequests: { a: '3', b: '0' },
            cachedInputTokens: { a: '7000000', b: '0' },
          },
          factorSources: { throughput: [pin], model_mix: [pin], retry: [pin], cache: [pin] },
        },
      ],
    },
  }
}
export async function decisionAnalysisGraphsFixture(unknownExpanded = false) {
  const model = sensitivityModel()
  const fixedModel = unknownExpanded
    ? {
        ...model,
        segments: model.segments.map((s) => ({
          ...s,
          alternatives: s.alternatives.map((a) =>
            s.id === 'expanded-capacity' && a.id === 'candidate' ? { ...a, fixedCash: null } : a,
          ),
        })),
      }
    : model
  const [costGraphs, sensitivity] = await Promise.all([
    createDecisionCostGraphs(costGraphsInput(), sensitivityHasher),
    evaluateDecisionSensitivity(
      sensitivityPolicy(),
      new DecisionDemandScenarioEvaluator(fixedModel, sensitivityHasher),
      { points: ['100000', '150000', '150001', '200000'], searchResolution: '0.000001' },
      sensitivityHasher,
    ),
  ])
  return { costGraphs, sensitivity }
}
