import { z } from 'zod'
import type { DecisionMultiAxisSensitivityDocument } from '@/application/enterprise/dtos/decision-sensitivity-axes'
import { decisionAxisPolicySchema } from './decision-axis-policy-schema'
import { enterpriseCostFromDto } from '@/application/enterprise/mappers/alternative'
import { Money } from '@/domain/value-objects/money'
import { parseEnterpriseDecimal } from '@/domain/enterprise/context'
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
const money = z.preprocess(
  (value) =>
    value instanceof Money ? { amount: value.amount.toString(), currency: value.currency } : value,
  z.strictObject({ amount: decimal, currency: z.string().regex(/^[A-Z]{3}$/) }),
)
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
  format: z.literal('decision-multi-axis-point/1'),
  engineVersion: z.literal('decision-multi-axis-sensitivity/1'),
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
  values: z.strictObject({
    axisValue: decimal,
    demand: decimal,
    wageMultiplier: decimal,
    usdFxRate: decimal.nullable(),
    gpuUtilization: decimal.nullable(),
    scenarioId: text.nullable(),
  }),
  segmentId: text.nullable(),
  pointKind: z.enum(['scenario', 'boundary_limit']),
})
const componentMoney = money.transform((v) =>
  Money.of(parseEnterpriseDecimal(v.amount), v.currency),
)
const componentScope = z.strictObject({
  fixedUsdFxRate: decimal.nullable(),
  usdTokenComponents: z
    .array(
      z.strictObject({
        alternativeId: text,
        input: z.strictObject({ amount: decimal, unitQuantity: decimal }).nullable(),
        output: z.strictObject({ amount: decimal, unitQuantity: decimal }).nullable(),
      }),
    )
    .max(16),
  gpuAlternativeIds: z.array(text).max(16),
  gpuCapacity: z
    .array(
      z.strictObject({
        alternativeId: text,
        period,
        unit: text,
        instanceCount: decimal,
        availableHours: decimal,
        throughputPerInstanceHour: decimal,
        sourcePin: z.strictObject({ id: z.uuid(), payloadHash: hash }),
        fixedCost: cost.transform(enterpriseCostFromDto),
        usdCost: componentMoney.nullable(),
        usdFixedRate: decimal.nullable(),
        usdComponentStatus: z.enum(['known', 'unknown', 'not_applicable']),
        laborComponentStatus: z.enum(['known', 'unknown', 'not_applicable']),
        costScopeCompatible: z.boolean(),
        knownPartialComponents: z
          .array(z.enum(['model_api', 'compute', 'personnel']))
          .max(3)
          .optional(),
        laborCost: componentMoney.nullable(),
      }),
    )
    .max(16),
})
const axisDescriptor = z.strictObject({
  axis: z.enum(['wage_multiplier', 'fx_rate', 'gpu_utilization', 'assumption_scenarios']),
  label: text,
  unit: text,
  interpretation: z.literal('scenario_range'),
  reason: text,
  low: decimal.nullable(),
  base: decimal.nullable(),
  high: decimal.nullable(),
  validDomain: z.strictObject({ min: decimal.nullable(), max: decimal.nullable() }),
  allowed: z.boolean(),
  reasonCode: text.nullable(),
})
const fixedPolicy = z.strictObject({
  evidenceRevisionId: z.uuid(),
  payloadHash: hash,
  sourceRevisionId: z.uuid(),
  sourceHash: hash,
  adoptedAt: z.iso.datetime({ offset: true }),
  document: decisionAxisPolicySchema,
})
const sourceManifest = z.strictObject({
  format: z.literal('decision-multi-axis-source/1'),
  engineVersion: z.literal('decision-multi-axis-sensitivity/1'),
  engineArtifactHash: hash,
  components: z.tuple([
    z.literal('evaluateOperatingSensitivity'),
    z.literal('evaluateInvestmentCashFlow'),
    z.literal('summarizeResourceUsage'),
  ]),
  model: decisionDemandModelSchema,
  componentScope,
  baselineAlternativeId: text,
  accessValidation: z.literal('required_at_caller'),
})
export const decisionMultiAxisSensitivityDocumentSchema = z.strictObject({
  format: z.literal('ai-cost-dashboard/decision-multi-axis-sensitivity'),
  version: z.literal(1),
  engineVersion: z.literal('decision-multi-axis-sensitivity/1'),
  engineArtifactHash: hash,
  accessValidation: z.literal('required_at_caller'),
  inputManifest: z.strictObject({
    engineVersion: z.literal('decision-multi-axis-sensitivity/1'),
    evaluationEngineVersion: z.literal('decision-multi-axis-sensitivity/1'),
    engineArtifactHash: hash,
    policy: decisionEstimationPolicySchema,
    axis: axisDescriptor,
    fixedPolicy,
    parentModelSourceManifestHash: hash,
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
    engineVersion: z.literal('decision-multi-axis-sensitivity/1'),
    axisLabel: text,
    axisUnit: text,
    rangeInterpretation: z.literal('scenario_range'),
    scenarios: z.array(z.strictObject({ id: text, label: text, pointValue: decimal })).max(32),
    verificationChecks: decisionEstimationPolicySchema.shape.checks,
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
}) satisfies z.ZodType<DecisionMultiAxisSensitivityDocument>
