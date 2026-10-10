import { z } from 'zod'
import type { evaluateDecisionSensitivity } from '@/application/enterprise/use-cases/evaluate-decision-sensitivity'
import {
  enterpriseDecimalSchema as decimal,
  enterprisePeriodSchema as period,
} from './enterprise-context-schema'
import {
  decisionDemandModelSchema,
  decisionEstimationPolicySchema,
} from './decision-analysis-model-schema'
const text = z.string().min(1).max(2000),
  hash = z.string().regex(/^[a-f0-9]{64}$/)
const money = z.strictObject({ amount: decimal, currency: z.string().regex(/^[A-Z]{3}$/) })
const cost = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('calculated'), value: money }),
  z.strictObject({
    status: z.literal('unknown'),
    reasonCode: text,
    missingFields: z.array(text),
    knownPartial: money.optional(),
  }),
  z.strictObject({ status: z.literal('not_applicable'), reasonCode: text }),
])
const capacity = z.enum(['feasible', 'violated', 'unknown', 'not_applicable'])
const limits = z.strictObject({
  maxAlternatives: z.literal(16),
  maxSegments: z.literal(32),
  maxEvaluations: z.number().int().min(1).max(1024),
  maxSearchIterations: z.literal(96),
  maxCashEventsPerAlternative: z.literal(128),
})
const breakpointPolicy = z.strictObject({
  segments: z
    .array(
      z.strictObject({
        id: text,
        min: decimal,
        max: decimal,
        includeMin: z.boolean(),
        includeMax: z.boolean(),
      }),
    )
    .max(32),
  demandMultiplier: decimal,
  searchResolution: decimal,
  displayPrecision: z.literal(2),
  supportLimits: limits,
})
const pointManifest = z.strictObject({
  format: z.literal('decision-sensitivity-point/1'),
  engineVersion: z.literal('decision-demand-sensitivity/1'),
  engineArtifactHash: hash,
  fixedInputManifestHash: hash,
  policy: z.strictObject({
    id: text,
    contentHash: hash,
    organizationId: z.uuid(),
    dataMode: z.enum(['demo', 'customer']),
    period,
    currency: text,
    costScope: z.enum(['direct_only', 'full_tca']),
  }),
  breakpointPolicy,
  values: z.strictObject({ demand: decimal, fx: decimal }),
  segmentId: text.nullable(),
  pointKind: z.enum(['scenario', 'boundary_limit']),
})
const sourceManifest = z.strictObject({
  format: z.literal('decision-demand-source/1'),
  engineVersion: z.literal('decision-demand-sensitivity/1'),
  engineArtifactHash: hash,
  components: z.tuple([
    z.literal('evaluateOperatingSensitivity'),
    z.literal('evaluateInvestmentCashFlow'),
    z.literal('summarizeResourceUsage'),
  ]),
  model: decisionDemandModelSchema,
  baselineAlternativeId: text,
  accessValidation: z.literal('required_at_caller'),
})
export const decisionSensitivityDocumentSchema = z.strictObject({
  format: z.literal('ai-cost-dashboard/decision-sensitivity'),
  version: z.literal(1),
  engineVersion: z.literal('decision-sensitivity-search/1'),
  engineArtifactHash: hash,
  accessValidation: z.literal('required_at_caller'),
  inputManifest: z.strictObject({
    engineVersion: z.literal('decision-sensitivity-search/1'),
    evaluationEngineVersion: z.literal('decision-demand-sensitivity/1'),
    engineArtifactHash: hash,
    policy: decisionEstimationPolicySchema,
    sourceManifest,
    sourceManifestHash: hash,
    breakpointPolicy,
    points: z
      .array(
        z.strictObject({
          value: decimal,
          segmentId: text.nullable(),
          pointKind: z.enum(['scenario', 'boundary_limit']),
          inputManifestHash: hash,
        }),
      )
      .max(1024),
  }),
  inputManifestHash: hash,
  result: z.strictObject({
    engineVersion: z.literal('decision-sensitivity-search/1'),
    interpretation: z.literal('conditional_cost'),
    costScope: z.literal('direct_only'),
    selectionRecommended: z.literal(false),
    syntheticDependency: z.boolean(),
    points: z
      .array(
        z.strictObject({
          value: decimal,
          segmentId: text.nullable(),
          kind: z.enum(['scenario', 'boundary_limit']),
          alternatives: z
            .array(
              z.strictObject({
                id: text,
                cost,
                costScope: z.literal('direct_only'),
                costComparison: z.enum(['comparable', 'unknown']),
                capacity,
                baseline: z.boolean(),
              }),
            )
            .max(16),
          inputManifest: pointManifest,
          inputManifestHash: hash,
        }),
      )
      .max(1024),
    pairs: z
      .array(
        z.strictObject({
          baselineAlternativeId: text,
          alternativeId: text,
          status: z.enum([
            'none',
            'crossing',
            'multiple_crossings',
            'contact',
            'coincident',
            'switch_only',
            'undetermined',
          ]),
          events: z
            .array(
              z.strictObject({
                kind: z.enum([
                  'crossing',
                  'contact',
                  'coincident_interval',
                  'discontinuous_switch',
                ]),
                value: decimal,
                displayValue: decimal,
                lower: decimal,
                upper: decimal,
                leftDifference: decimal,
                rightDifference: decimal,
              }),
            )
            .max(1024),
          unresolvedSegments: z.array(text),
        }),
      )
      .max(16),
    feasibleSegments: z
      .array(
        z.strictObject({
          segmentId: text,
          min: decimal,
          max: decimal,
          includeMin: z.boolean(),
          includeMax: z.boolean(),
          alternatives: z
            .array(
              z.strictObject({ id: text, capacity, costStatus: z.enum(['calculated', 'unknown']) }),
            )
            .max(16),
          interpolation: z.enum(['continuous_with_fixed_inputs', 'unavailable']),
        }),
      )
      .max(1024),
    breakpoints: z
      .array(
        z.strictObject({
          value: decimal,
          leftSegmentId: text,
          rightSegmentId: text,
          alternatives: z
            .array(
              z.strictObject({
                id: text,
                continuity: z.enum(['unknown', 'continuous', 'discontinuous']),
              }),
            )
            .max(16),
        }),
      )
      .max(32),
    evaluations: z.number().int().min(1).max(1024),
    supportLimits: limits,
  }),
  resultHash: hash,
  fingerprint: hash,
}) satisfies z.ZodType<Awaited<ReturnType<typeof evaluateDecisionSensitivity>>>
