import { z } from 'zod'
import type { DecisionCostGraphsDto } from '@/application/enterprise/decision-cost-graphs'
import { ENTERPRISE_RECOGNITION_BASES } from '@/domain/enterprise/context'
import { DECISION_COST_DRIVER_POLICY } from '@/domain/enterprise/decision-cost-drivers'
import { enterprisePeriodSchema, enterpriseDecimalSchema } from './enterprise-context-schema'

const decimal = enterpriseDecimalSchema
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const text = z.string().min(1).max(2000)
const pin = z.strictObject({
  kind: z.enum([
    'decision_fact',
    'input_snapshot',
    'tca_evaluation',
    'public_reference',
    'reconciliation',
    'policy',
  ]),
  id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/),
  payloadHash: hash,
})
const basis = z.strictObject({
  organizationId: z.uuid(),
  dataMode: z.enum(['demo', 'customer']),
  serviceId: z.uuid(),
  period: enterprisePeriodSchema,
  currency: z.string().regex(/^[A-Z]{3}$/),
  recognitionBasis: z.enum(ENTERPRISE_RECOGNITION_BASES),
  scopeKey: text,
})
const state = z.strictObject({
  requests: decimal.nullable(),
  modelShares: z.record(z.string(), decimal).nullable(),
  retryRequests: z.record(z.string(), decimal).nullable(),
  cachedInputTokens: z.record(z.string(), decimal).nullable(),
})
const amount = z.strictObject({ amount: decimal.nullable(), complete: z.boolean() })
const factor = z.enum(['throughput', 'model_mix', 'retry', 'cache'])
const group = z.strictObject({
  key: text,
  fixedCost: decimal.nullable(),
  retryRepresentation: z.enum(['separate', 'included_in_throughput']),
  cacheRepresentation: z.enum(['separate', 'included_in_model_mix']),
  models: z
    .array(
      z.strictObject({
        key: text,
        inputTokensPerRequest: decimal,
        outputTokensPerRequest: decimal,
        inputPerMillion: decimal.nullable(),
        outputPerMillion: decimal.nullable(),
        cacheReadPerMillion: decimal.nullable(),
      }),
    )
    .min(1)
    .max(100),
  before: state,
  after: state,
  factorSources: z.strictObject({
    throughput: z.array(pin),
    model_mix: z.array(pin),
    retry: z.array(pin),
    cache: z.array(pin),
  }),
})
const trend = basis.extend({
  key: text,
  kind: z.enum(['observed', 'forecast', 'budget']),
  representation: z.enum([
    'reported_cost',
    'invoiced_cost',
    'usage_estimate',
    'forecast',
    'budget',
  ]),
  coveredPeriod: enterprisePeriodSchema,
  dataThrough: z.iso.datetime({ offset: true }).nullable(),
  amount: decimal.nullable(),
  complete: z.boolean(),
  pins: z.array(pin),
})
const step = z.strictObject({
  factor,
  amount: decimal.nullable(),
  knownPartial: decimal.nullable(),
  reasonCodes: z.array(text),
  groups: z.array(
    z.strictObject({
      key: text,
      amount: decimal.nullable(),
      reasonCode: text.nullable(),
      beforeCost: decimal.nullable(),
      afterCost: decimal.nullable(),
      before: state,
      after: state,
      sources: z.array(pin),
    }),
  ),
})
const waterfallResult = z.strictObject({
  policyVersion: z.literal(DECISION_COST_DRIVER_POLICY),
  order: z.tuple([
    z.literal('throughput'),
    z.literal('model_mix'),
    z.literal('retry'),
    z.literal('cache'),
  ]),
  currency: z.string().regex(/^[A-Z]{3}$/),
  opening: decimal.nullable(),
  closing: decimal.nullable(),
  openingKnownPartial: decimal.nullable(),
  closingKnownPartial: decimal.nullable(),
  steps: z.array(step),
  knownContribution: decimal,
  residual: decimal.nullable(),
  reconstructedClosing: decimal.nullable(),
  residualMeaning: z.literal('unattributed'),
  causalAttribution: z.literal(false),
  comparisonAvailable: z.boolean(),
})
const unavailableWaterfall = waterfallResult.extend({
  opening: z.null(),
  closing: z.null(),
  steps: z.tuple([]),
  knownContribution: z.null(),
  residual: z.null(),
  reconstructedClosing: z.null(),
  comparisonAvailable: z.literal(false),
})
export const decisionCostGraphDocumentSchema: z.ZodType<DecisionCostGraphsDto> = z.strictObject({
  format: z.literal('ai-cost-dashboard/decision-cost-graphs'),
  version: z.literal(1),
  engineVersion: z.literal('decision-cost-graphs/1'),
  engineArtifactHash: hash,
  inputManifest: z.strictObject({
    before: basis,
    after: basis,
    periodPolicy: z.enum(['same_period', 'sequential_periods']),
    openingPins: z.array(pin),
    closingPins: z.array(pin),
    reconciliationPolicy: text.nullable(),
    syntheticDependency: z.boolean(),
    trend: z.array(trend).max(366),
    waterfall: z.strictObject({
      currency: z.string().regex(/^[A-Z]{3}$/),
      opening: amount,
      closing: amount,
      groups: z.array(group),
    }),
    engineVersion: z.literal('decision-cost-graphs/1'),
    engineArtifactHash: hash,
    policyVersion: z.literal(DECISION_COST_DRIVER_POLICY),
    formulaIds: z.array(z.enum(['api.token_cost', 'api.token_cost_discounted'])),
    pins: z.array(pin),
  }),
  inputManifestHash: hash,
  resultHash: hash,
  fingerprint: hash,
  result: z.strictObject({
    beforeBasis: basis,
    afterBasis: basis,
    trend: z.array(trend.extend({ knownPartial: decimal.nullable(), partialPeriod: z.boolean() })),
    waterfall: z.union([waterfallResult, unavailableWaterfall]),
    comparisonRestriction: z.literal('COMPARISON_SCOPE_MISMATCH').nullable(),
    syntheticDependency: z.boolean(),
    causalAttribution: z.literal(false),
  }),
  accessValidation: z.literal('required_at_hydration_and_return'),
  persisted: z.literal(false),
})
