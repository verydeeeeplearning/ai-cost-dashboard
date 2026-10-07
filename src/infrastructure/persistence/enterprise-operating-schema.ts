import { z } from 'zod'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  assertOperatingRecord,
  type OperatingRecord,
} from '@/domain/enterprise/operating-revisions'
import { ENTERPRISE_QUANTITY_UNITS } from '@/domain/enterprise/context'
import { businessServiceSchema } from './business-service-schema'
import {
  enterpriseUuidSchema as uuid,
  enterpriseDecimalSchema as decimal,
  enterpriseScopeSchema as scope,
  enterprisePeriodSchema as period,
  enterpriseQuantitySchema as quantity,
  enterpriseEvidenceRefSchema as evidence,
  enterpriseRevisionSchema as revision,
} from './enterprise-context-schema'
const id = z.string().trim().min(1).max(200)
export const operatingRetrySchema = z.strictObject({
  id,
  maxAdditionalAttempts: z.number().int().min(0).max(100),
  retryFraction: decimal,
})
export const operatingModelFieldsSchema = z.strictObject({
  period,
  populationId: id,
  steps: z
    .array(
      z.strictObject({
        id,
        executionMode: z.enum(['human', 'assist', 'automated']),
        predecessorStepIds: z.array(id).max(1000),
        inputUnit: z.enum(ENTERPRISE_QUANTITY_UNITS),
        outputUnit: z.enum(ENTERPRISE_QUANTITY_UNITS),
        humanMinutesPerItem: decimal,
        processingMinutesPerItem: decimal,
        waitingMinutesPerItem: decimal,
        roleId: id.nullable(),
        branch: z.strictObject({ groupId: id, branchId: id }).nullable(),
        retryPolicyId: id.nullable(),
      }),
    )
    .min(1)
    .max(1000),
  retryPolicies: z.array(operatingRetrySchema).max(1000),
  branchGroups: z
    .array(
      z.strictObject({
        id,
        populationId: id,
        branches: z
          .array(z.strictObject({ id, fraction: decimal }))
          .min(1)
          .max(1000),
        unclassifiedFraction: decimal,
      }),
    )
    .max(1000),
  capacities: z
    .array(z.strictObject({ id, capacitySourceId: id, roleId: id, availableMinutes: decimal }))
    .max(1000),
  assignments: z.array(z.strictObject({ stepId: id, capacityId: id, minutes: decimal })).max(10000),
})
export const operatingAssistedFieldsSchema = z.strictObject({
  demand: quantity,
  baselineMinutesPerItem: decimal,
  reviewMinutesPerItem: decimal,
  acceptedAdjustmentMinutesPerItem: decimal,
  fallbackMinutesPerItem: decimal,
  acceptedFraction: decimal,
  retryPolicy: operatingRetrySchema,
  inputTokensPerCall: decimal,
  outputTokensPerCall: decimal,
  operationsMinutes: decimal,
  appliedEffectRefs: z
    .array(
      z.strictObject({ effectId: id, appliedBy: z.enum(['engine', 'ledger', 'operating_model']) }),
    )
    .max(1000),
})
const money = z
  .preprocess(
    (value) =>
      value instanceof Money
        ? { amount: value.amount.toString(), currency: value.currency }
        : value,
    z.strictObject({ amount: decimal, currency: z.string().regex(/^[A-Z]{3}$/) }),
  )
  .transform((v) => Money.of(Decimal.parse(v.amount), v.currency))
export const operatingPricingSchema = z.strictObject({
  inputPricePerMillion: money,
  outputPricePerMillion: money,
  humanPricePerMinute: money,
  additionalCost: money,
})
export const operatingDemandFieldsSchema = z.strictObject({
  period,
  populationId: id,
  unit: z.enum(['item', 'request']),
  limit: decimal,
  overflowDisposition: z.enum(['rejected', 'queued', 'alternative']),
  alternativeQuality: z.enum(['equivalent', 'different', 'unknown']).nullable(),
})
export const operatingCalculationSchema = z.strictObject({
  kind: z.literal('calculation_run'),
  calculationRunId: uuid,
  scenarioRevisionId: uuid,
  resultHash: z.string().regex(/^[a-f0-9]{64}$/),
  classificationBindingRevisionIds: z.array(uuid).max(1000).optional(),
})
export const operatingExecutionSchema = z.discriminatedUnion('kind', [
  operatingCalculationSchema,
  z.strictObject({ kind: z.literal('operational_execution'), revisionId: uuid }),
])
export const operatingEventInputSchema = z.strictObject({
  capacitySourceId: id,
  targetServiceId: uuid,
  targetServiceRevisionId: uuid,
  roleId: id,
  minutes: decimal,
  stage: z.enum(['planned', 'assignment_confirmed', 'executed', 'observed']),
  previousEventId: uuid.nullable(),
  evidenceRef: evidence.nullable(),
  execution: operatingExecutionSchema.nullable(),
  laborDatasetRevisionId: uuid.nullable(),
  claimBasis: z.enum(['planned', 'synthetic', 'actual']),
})
const base = {
  ...scope.shape,
  ...revision.shape,
  serviceId: uuid,
  serviceRevisionId: uuid,
  name: z.string().trim().min(1).max(200),
  evidenceRefs: z.array(evidence).max(1000),
}
export const operatingModelRecordSchema = z.strictObject({
  ...base,
  kind: z.literal('operating_model'),
  model: operatingModelFieldsSchema.extend({ scope }),
  assisted: operatingAssistedFieldsSchema.extend({ scope }),
  laborDatasetRevisionId: uuid.nullable(),
  pricing: operatingPricingSchema.nullable(),
  claimBasis: z.literal('assumption'),
})
export const operatingDemandRecordSchema = z.strictObject({
  ...base,
  kind: z.literal('demand_policy'),
  operatingRevisionId: uuid,
  policy: operatingDemandFieldsSchema.extend({ scope }),
  operationallyApplied: z.literal(false),
})
const event = z.strictObject({
  id: uuid,
  capacitySourceId: id,
  targetServiceId: uuid,
  roleId: id,
  minutes: decimal,
  stage: z.enum(['planned', 'assignment_confirmed', 'executed', 'observed']),
  previousEventId: uuid.nullable(),
  evidenceRevisionId: uuid.nullable(),
})
export const operatingRedeploymentRecordSchema = z.strictObject({
  ...base,
  kind: z.literal('redeployment_plan'),
  operatingRevisionId: uuid,
  plan: z.strictObject({
    scope,
    period,
    sources: z
      .array(
        z.strictObject({
          capacitySourceId: id,
          roleId: id,
          availableMinutes: decimal,
          evidenceState: z.enum(['planned', 'observed']),
        }),
      )
      .max(1000),
    events: z.array(event).max(10000),
  }),
  eventBindings: z
    .array(
      z.strictObject({
        eventId: uuid,
        targetServiceRevisionId: uuid,
        evidenceRef: evidence.nullable(),
        execution: operatingExecutionSchema.nullable(),
        laborDatasetRevisionId: uuid.nullable(),
        claimBasis: z.enum(['planned', 'synthetic', 'actual']),
      }),
    )
    .max(10000),
})
export const operatingRecordSchema = z
  .discriminatedUnion('kind', [
    operatingModelRecordSchema,
    operatingDemandRecordSchema,
    operatingRedeploymentRecordSchema,
  ])
  .superRefine((value, ctx) => {
    try {
      assertOperatingRecord(value)
    } catch (error) {
      ctx.addIssue({
        code: 'custom',
        message: error instanceof Error ? error.message : '유효하지 않은 운영 개정입니다.',
      })
    }
  }) satisfies z.ZodType<OperatingRecord>
export const operatingIdentitySchema = businessServiceSchema.safeExtend({
  kind: z.enum(['operating_model', 'demand_policy', 'redeployment_plan']),
  serviceId: uuid,
})
