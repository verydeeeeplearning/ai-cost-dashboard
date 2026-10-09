import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type { BillingLedgerMaterialization } from '@/domain/enterprise/billing-ledger-materialization'
import { enterpriseUuidSchema, enterpriseDataModeSchema } from './enterprise-context-schema'
import {
  billingAdmissionSchema,
  billingMappingRevisionSchema,
  billingDocumentHash,
} from './billing-scope-mapping-schema'
import { TCA_CATEGORIES } from '@/domain/tca/cost-boundary-revision'
const uuid = enterpriseUuidSchema
const hash = z.string().regex(/^[a-f0-9]{64}$/)
export const billingLedgerMaterializeInputSchema = z
  .strictObject({
    dataMode: z.literal('demo'),
    mappingRevisionId: uuid,
    mappingHash: hash,
    admissions: z
      .array(z.strictObject({ id: uuid, payloadHash: hash }))
      .min(1)
      .max(1000),
    join: z.enum(['cost_only', 'cost_outcome_value']),
    expectedFingerprint: hash,
    ledgerId: uuid.nullable(),
    expectedRevisionId: uuid.nullable(),
    expectedGeneration: z.number().int().min(0),
  })
  .refine((v) =>
    v.ledgerId === null
      ? v.expectedRevisionId === null && v.expectedGeneration === 0
      : v.expectedRevisionId !== null && v.expectedGeneration > 0,
  )
const economicEventIdentitySchema = z.strictObject({
  policyVersion: z.literal('mapped-economic-event/1'),
  kind: z.enum(['fixed_cost_line', 'declared_billing_alias']),
  organizationId: uuid,
  dataMode: enterpriseDataModeSchema,
  serviceId: uuid,
  provider: z.string().min(1).max(200),
  externalAccountId: z.string().min(1).max(200),
  period: z.strictObject({
    start: z.iso.datetime(),
    end: z.iso.datetime(),
    timeZone: z.string().min(1),
  }),
  component: z.enum(['charge', 'tax', 'credit', 'refund']),
  declaredEvent: z.string().min(1).max(200),
  references: z.array(z.strictObject({ id: uuid, payloadHash: hash })).max(1000),
})
export const billingLedgerBindingSchema = z.strictObject({
  mapping: billingMappingRevisionSchema,
  admissions: z.array(billingAdmissionSchema).min(1).max(1000),
  processingRights: z
    .array(z.strictObject({ admissionId: uuid, id: uuid, payloadHash: hash }))
    .min(1)
    .max(1000),
  dataFingerprint: hash,
  join: z.enum(['cost_only', 'cost_outcome_value']),
  headImportIds: z.array(uuid).min(1).max(1000),
  categoryId: z.enum(TCA_CATEGORIES),
  legacyComponent: z.enum(['compute', 'software', 'facility', 'personnel', 'maintenance']),
  ownerRole: z.string().min(1).max(200),
  rows: z
    .array(
      z.strictObject({
        recordId: uuid,
        importId: uuid,
        sourceHash: hash,
        parserVersion: z.literal('billing-csv/1'),
        original: billingAdmissionSchema.shape.rows.element.shape.original,
        mappedEconomicEventId: z.string().min(1).max(200),
        economicEventId: uuid,
        economicEventIdentity: economicEventIdentitySchema.optional(),
      }),
    )
    .min(1)
    .max(1000),
})
const schema = z.strictObject({
  format: z.literal('ai-cost-dashboard/billing-ledger-materialization'),
  version: z.union([z.literal(1), z.literal(2)]),
  organizationId: uuid,
  dataMode: enterpriseDataModeSchema,
  id: uuid,
  createdAt: z.iso.datetime(),
  createdBy: uuid,
  payloadHash: hash,
  ledgerId: uuid,
  ledgerRevisionId: uuid,
  boundaryRevisionId: uuid,
  generation: z.number().int().positive(),
  bindingHash: hash,
  binding: billingLedgerBindingSchema,
  lines: z
    .array(z.strictObject({ recordId: uuid, costLineRevisionId: uuid, payloadHash: hash }))
    .min(1)
    .max(1000),
})
export function billingMaterializationHash(
  value: Omit<BillingLedgerMaterialization, 'payloadHash'> | BillingLedgerMaterialization,
) {
  const unsigned: Record<string, unknown> = { ...value }
  delete unsigned.payloadHash
  return billingDocumentHash(unsigned)
}
export function parseBillingLedgerMaterialization(raw: unknown): BillingLedgerMaterialization {
  try {
    const v = schema.parse(raw)
    if (
      v.dataMode !== 'demo' ||
      v.binding.rows.some((r) =>
        v.version === 2
          ? r.economicEventIdentity === undefined
          : r.economicEventIdentity !== undefined,
      ) ||
      v.binding.mapping.organizationId !== v.organizationId ||
      v.binding.mapping.dataMode !== v.dataMode ||
      billingDocumentHash(v.binding) !== v.bindingHash ||
      billingMaterializationHash(v) !== v.payloadHash ||
      v.lines.length !== v.binding.rows.length ||
      new Set(v.lines.map((n) => n.recordId)).size !== v.lines.length ||
      new Set(v.lines.map((n) => n.costLineRevisionId)).size !== v.lines.length ||
      v.lines.some((n) => !v.binding.rows.some((r) => r.recordId === n.recordId))
    )
      throw new Error('scope/hash/row mismatch')
    return v
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
}
