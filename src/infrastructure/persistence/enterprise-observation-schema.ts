import { economicEvaluationResult1Schema } from './economic-evaluation-schema'
import { EXECUTION_OUTCOMES } from '@/domain/enterprise/decision-execution-plan'
import 'server-only'
import { z } from 'zod'
import { assertObservationRevision } from '@/domain/enterprise/observation-record'
import { assertRevenueRow } from '@/domain/enterprise/revenue-dataset'
import { COMMERCIAL_BILLING_UNITS } from '@/domain/enterprise/service-commercial-plan'
import {
  enterpriseDecimalSchema as dec,
  enterprisePeriodSchema as period,
  enterpriseRevisionSchema,
  enterpriseScopeSchema,
  enterpriseUuidSchema as uuid,
} from './enterprise-context-schema'
const text = z.string().min(1).max(200),
  nullable = z.string().max(2000).nullable(),
  count = z.string().regex(/^[0-9]{1,200}$/)
const base = {
  ...enterpriseRevisionSchema.shape,
  ...enterpriseScopeSchema.shape,
  schemaVersion: z.literal(1),
  serviceId: uuid,
}
export const reviewConditionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('manual') }),
  z.strictObject({ kind: z.literal('deadline'), dueAt: z.string() }),
  z.strictObject({
    kind: z.literal('evidence_event'),
    event: z.enum(['corrected', 'rejected', 'withdrawn']),
  }),
  z.strictObject({
    kind: z.literal('metric'),
    metric: text,
    period,
    operator: z.enum(['gt', 'gte', 'lt', 'lte']),
    threshold: dec,
    unit: text,
  }),
])
export const revenueRowSchema = z
  .strictObject({
    transactionKey: text,
    transactionAt: z.string(),
    servicePeriod: period,
    currency: z.string().regex(/^[A-Z]{3}$/),
    gross: dec,
    discount: dec,
    refund: dec,
    recognized: dec,
    recognitionPolicy: z.enum(['cash_received', 'service_period']),
    unit: z.enum(COMMERCIAL_BILLING_UNITS),
    quantity: dec,
  })
  .superRefine((v, c) => {
    try {
      assertRevenueRow(v)
    } catch (e) {
      c.addIssue({
        code: 'custom',
        message: e instanceof Error ? e.message : '유효하지 않은 매출입니다.',
      })
    }
  })
export const commercialPlanFieldsSchema = z.strictObject({
  providerInput: z
    .strictObject({
      inputId: uuid,
      inputHash: z.string().regex(/^[a-f0-9]{64}$/),
      priceBasis: z.enum(['public_reference', 'reviewed_quote', 'hypothesis']),
    })
    .optional(),
  priceTiers: z
    .array(z.strictObject({ upTo: count.nullable(), price: dec }))
    .max(100)
    .optional(),
  outcomeUnitsPerBillingUnit: dec.nullable().optional(),
  period,
  unit: z.enum(COMMERCIAL_BILLING_UNITS),
  currency: z.string().regex(/^[A-Z]{3}$/),
  demand: dec.nullable(),
  price: dec.nullable(),
  priceBasis: z.enum(['user_assumption', 'customer_evidence', 'public_competitor']),
  qualityRate: dec.nullable(),
  includedUnits: count,
  overagePolicy: z.enum(['charge', 'block']),
  unitLimit: count.nullable(),
  baseFee: dec,
  discount: dec,
  refund: dec,
  supportCost: dec.nullable(),
  cost: z.strictObject({ amount: dec, complete: z.boolean(), supportIncluded: z.boolean() }),
  incrementalCost: dec.nullable(),
})
export const observationFieldsSchema = z.discriminatedUnion('recordKind', [
  z.strictObject({
    recordKind: z.literal('value_claim'),
    serviceId: uuid,
    period,
    currency: text,
    recognitionBasis: z.enum(['cash', 'period_cost', 'commitment', 'incremental', 'avoidable']),
    scopeKey: text,
    kind: z.enum([
      'cash_saving',
      'revenue',
      'contribution_margin',
      'capital_released',
      'potential_labor',
    ]),
    amount: dec,
    effectKey: text,
    duplicateResolution: z.enum(['unresolved', 'representative', 'excluded']),
    state: z.enum(['draft', 'evidence_attached', 'reviewed', 'finance_confirmed', 'rejected']),
    evidenceRevisionIds: z.array(uuid).max(100),
    adjustments: z
      .array(z.strictObject({ lineId: text, economicEventId: text, amount: dec }))
      .max(100),
    syntheticDependency: z.boolean(),
  }),
  z.strictObject({
    recordKind: z.literal('review_condition'),
    serviceId: uuid,
    targetRevisionId: uuid,
    condition: reviewConditionSchema,
  }),
  z.strictObject({
    recordKind: z.literal('review_signal'),
    serviceId: uuid,
    conditionRevisionId: uuid,
    targetRevisionId: uuid,
    causeKey: text,
    state: z.enum(['open', 'acknowledged', 'resolved', 'deferred']),
    newEvaluationRunId: uuid.nullable(),
    syntheticDependency: z.boolean(),
  }),
  z.strictObject({
    recordKind: z.literal('customer_segment'),
    serviceId: uuid,
    name: text,
    description: z.string().max(2000),
    syntheticDependency: z.boolean(),
  }),
  z.strictObject({
    recordKind: z.literal('commercial_plan'),
    serviceId: uuid,
    segmentRevisionId: uuid,
    definitionRevisionId: uuid,
    fields: commercialPlanFieldsSchema,
    syntheticDependency: z.boolean(),
  }),
  z.strictObject({
    recordKind: z.literal('revenue_dataset'),
    serviceId: uuid,
    definitionRevisionId: uuid,
    segmentRevisionId: uuid,
    sourceImportId: uuid,
    sourceHash: z.string().regex(/^[a-f0-9]{64}$/),
    mappingRevisionId: uuid,
    period,
    records: z.array(revenueRowSchema).max(10000),
    completeness: z.enum(['complete', 'partial']),
    missingScope: nullable,
    datumBasis: z.enum(['assumed', 'observed']),
    syntheticDependency: z.boolean(),
  }),
  z.strictObject({
    recordKind: z.literal('economic_evaluation'),
    serviceId: uuid,
    document: economicEvaluationResult1Schema,
  }),
  z.strictObject({
    recordKind: z.literal('execution_observation'),
    serviceId: uuid,
    executionPlanId: uuid,
    decisionRecordId: uuid,
    occurredAt: z.string(),
    outcome: z.enum(EXECUTION_OUTCOMES),
    description: z.string().trim().min(1).max(2000),
    correctsObservationRevisionId: uuid.nullable(),
    syntheticDependency: z.literal(true),
  }),
])
export const observationRevisionSchema = z
  .discriminatedUnion('recordKind', [
    observationFieldsSchema.options[0].extend(base),
    observationFieldsSchema.options[1].extend(base),
    observationFieldsSchema.options[2].extend(base),
    observationFieldsSchema.options[3].extend(base),
    observationFieldsSchema.options[4].extend(base),
    observationFieldsSchema.options[5].extend(base),
    observationFieldsSchema.options[6].extend(base),
    observationFieldsSchema.options[7].extend(base),
  ])
  .superRefine((v, c) => {
    try {
      assertObservationRevision(v)
    } catch (e) {
      c.addIssue({
        code: 'custom',
        message: e instanceof Error ? e.message : '유효하지 않은 개정입니다.',
      })
    }
  })
