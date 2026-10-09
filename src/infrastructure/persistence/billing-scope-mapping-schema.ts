import 'server-only'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  BillingDemoAdmission,
  BillingMappingRevision,
} from '@/domain/enterprise/billing-scope-mapping'
import { enterprisePeriodSchema, enterpriseUuidSchema } from './enterprise-context-schema'
import { BILLING_VARIANCE_ORDER } from '@/domain/enterprise/billing-scope-comparison'
const uuid = enterpriseUuidSchema
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const ref = z.strictObject({ id: uuid, payloadHash: hash })
const unique = <T extends z.ZodType>(schema: T) =>
  z
    .array(schema)
    .min(1)
    .max(5000)
    .refine((a) => new Set(a.map((v) => canonicalJson(v))).size === a.length)
const metadata = {
  id: uuid,
  entityId: uuid,
  revisionNo: z.number().int().positive(),
  parentRevisionId: uuid.nullable(),
  schemaVersion: z.literal(1),
  payloadHash: hash,
  createdAt: z.iso.datetime(),
  createdBy: uuid,
  organizationId: uuid,
  dataMode: z.literal('demo'),
}
const ordered = <T extends { factor: string }>(steps: readonly T[]) =>
  steps.length === BILLING_VARIANCE_ORDER.length &&
  steps.every((step, index) => step.factor === BILLING_VARIANCE_ORDER[index])
const selectionStep = z.strictObject({
  factor: z.enum(BILLING_VARIANCE_ORDER),
  runId: uuid.nullable(),
  selectedCostLineRevisionIds: unique(uuid).optional(),
})
export const billingCounterfactualSelectionSchema = z.strictObject({
  reproducedRunId: uuid,
  steps: z
    .array(selectionStep)
    .length(7)
    .refine(ordered)
    .refine((steps) => {
      let missing = false
      return steps.every((step) => {
        if (step.runId === null) {
          missing = true
          return step.selectedCostLineRevisionIds === undefined
        }
        return !missing
      })
    }),
})
const runPin = z.strictObject({
  runId: uuid,
  inputHash: hash,
  resultHash: hash,
  fingerprint: hash,
  boundary: ref,
  ledger: ref,
  costLines: unique(ref),
})
export const billingCounterfactualBindingSchema = z.strictObject({
  format: z.literal('billing-counterfactual/1'),
  engineVersion: z.string().min(1).max(100),
  engineArtifactHash: hash,
  policyVersion: z.string().min(1).max(100),
  syntheticDependency: z.literal(true),
  reproduced: runPin,
  steps: z
    .array(
      z.strictObject({
        factor: z.enum(BILLING_VARIANCE_ORDER),
        run: runPin.nullable(),
        reasonCode: z.literal('COUNTERFACTUAL_INPUT_UNAVAILABLE').nullable(),
      }),
    )
    .length(7)
    .refine(ordered)
    .refine((steps) => {
      let missing = false
      return steps.every((step) => {
        if (step.run === null) {
          missing = true
          return step.reasonCode === 'COUNTERFACTUAL_INPUT_UNAVAILABLE'
        }
        return !missing && step.reasonCode === null
      })
    }),
})
export const billingMappingFieldsSchema = z.strictObject({
  counterfactual: billingCounterfactualSelectionSchema.optional(),
  dataMode: z.literal('demo'),
  serviceId: uuid,
  serviceRevisionId: uuid,
  planLedgerRevisionId: uuid,
  boundaryRevisionId: uuid,
  definitionRevisionId: uuid,
  selectedCostLineRevisionIds: unique(uuid),
  admissionIds: unique(uuid),
  components: unique(z.enum(['charge', 'tax', 'credit', 'refund'])),
  rowRules: unique(
    z.strictObject({
      sourceRecordId: z.string().trim().min(1).max(200),
      economicEventId: z.string().trim().min(1).max(200),
    }),
  ),
  outcomeDatasetRevisionId: uuid.nullable(),
  valueRevisionIds: z.array(uuid).max(100),
  economicEvaluationRevisionId: uuid.nullable(),
})
const original = z.strictObject({
  recordKind: z.literal('cost'),
  periodStart: z.string(),
  periodEnd: z.string(),
  costKind: z.enum(['reported_cost', 'invoiced_cost', 'usage_estimate']),
  component: z.enum(['charge', 'tax', 'credit', 'refund']),
  amount: z.string(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  quantity: z.string(),
  unit: z.string(),
  sourceRecordId: z.string(),
  externalProjectId: z.string().nullable(),
  workspaceId: z.string().nullable(),
  modelId: z.string().nullable(),
  dimension: z.string().nullable(),
  taxIncluded: z.boolean().nullable(),
  creditsIncluded: z.boolean().nullable(),
  finalized: z.boolean().nullable(),
  note: z.string().nullable(),
})
export const billingAdmissionSchema = z.strictObject({
  ...metadata,
  importId: uuid,
  fixtureId: z.string(),
  provider: z.string(),
  externalAccountId: z.string(),
  costKind: z.enum(['reported_cost', 'invoiced_cost', 'usage_estimate']),
  period: enterprisePeriodSchema,
  origin: z.literal('bundled_synthetic_fixture'),
  syntheticDependency: z.literal(true),
  rawBytesHash: hash,
  parser: z.strictObject({
    version: z.literal('billing-csv/1'),
    artifactHash: hash,
    fieldMappingHash: hash,
    normalizedHash: hash,
  }),
  source: ref,
  capture: ref,
  rights: ref,
  evidence: ref,
  rows: unique(z.strictObject({ recordId: uuid, original })),
})
const mappingShape = {
  ...metadata,
  serviceId: uuid,
  service: ref,
  ledger: ref,
  boundary: ref,
  definition: ref,
  costLines: unique(ref),
  admissions: unique(ref),
  applicability: unique(ref),
  provider: z.string(),
  externalAccountId: z.string(),
  costKind: z.enum(['reported_cost', 'invoiced_cost', 'usage_estimate']),
  period: enterprisePeriodSchema,
  currency: z.string().regex(/^[A-Z]{3}$/),
  recognitionBasis: z.enum(['period_cost', 'nominal_cash']),
  components: billingMappingFieldsSchema.shape.components,
  rowRules: billingMappingFieldsSchema.shape.rowRules,
  outcome: ref.nullable(),
  values: z.array(ref).max(100),
  economicEvaluation: ref.nullable(),
  syntheticDependency: z.literal(true),
}
export const billingMappingRevisionSchema = z.discriminatedUnion('schemaVersion', [
  z.strictObject(mappingShape),
  z.strictObject({
    ...mappingShape,
    schemaVersion: z.literal(2),
    counterfactual: billingCounterfactualBindingSchema,
  }),
])
export const billingDocumentHash = (v: unknown) =>
  createHash('sha256').update(canonicalJson(v)).digest('hex')
export function billingRevisionHash(v: { readonly payloadHash: string }) {
  const unsigned: Record<string, unknown> = { ...v }
  delete unsigned.payloadHash
  return billingDocumentHash(unsigned)
}
function strict<
  T extends { payloadHash: string; revisionNo: number; parentRevisionId: string | null },
>(schema: z.ZodType<T>, raw: unknown): T {
  try {
    const v = schema.parse(raw)
    if (
      billingRevisionHash(v) !== v.payloadHash ||
      (v.revisionNo === 1) !== (v.parentRevisionId === null)
    )
      throw new Error('hash/parent')
    return v
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
}
export const parseBillingAdmission = (raw: unknown): BillingDemoAdmission =>
  strict(billingAdmissionSchema, raw)
export const parseBillingMappingRevision = (raw: unknown): BillingMappingRevision =>
  strict(billingMappingRevisionSchema, raw)
