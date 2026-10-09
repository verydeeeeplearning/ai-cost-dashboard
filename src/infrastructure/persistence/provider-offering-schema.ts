import { z } from 'zod'
import {
  enterpriseUuidSchema as id,
  enterpriseDecimalSchema as decimal,
  enterprisePeriodSchema,
  enterpriseProvenanceSchema,
  enterpriseRevisionSchema,
  enterpriseScopeSchema,
} from './enterprise-context-schema'
import {
  assertProviderOfferingRevision,
  assertProviderPriceRevision,
  assertProviderFrozenInput,
} from '@/domain/providers/provider-offering'
import { assertProviderApplicationRevision } from '@/domain/providers/provider-evidence-applicability'
const text = z.string().min(1).max(1000),
  hash = z.string().regex(/^[a-f0-9]{64}$/)
export const providerEvidenceLinkSchema = z.strictObject({
  context: z.discriminatedUnion('scope', [
    z.strictObject({ scope: z.literal('public') }),
    z.strictObject({ scope: z.literal('organization'), ...enterpriseScopeSchema.shape }),
  ]),
  evidenceRevisionId: id,
  applicabilityRevisionId: id,
})
const ref = z.strictObject({ id, hash })
export const providerBindingSchema = z.strictObject({
  ...providerEvidenceLinkSchema.shape,
  role: z.enum(['price', 'public_assessment', 'technical_measurement']),
  source: ref,
  capture: z.strictObject({
    id,
    hash,
    mode: z.enum(['stored', 'link_only']),
    rawBytesHash: hash.nullable(),
  }),
  captureRights: ref,
  processingRights: ref,
  evidence: ref,
  applicability: ref,
  syntheticDependency: z.boolean(),
})
export const providerOfferingFieldsSchema = z.strictObject({
  providerKey: text,
  providerName: text,
  region: text,
  sku: text,
  gpuModel: text,
  supportScope: z.enum(['included', 'excluded', 'unknown']),
  supportDetails: text.nullable(),
  provenance: enterpriseProvenanceSchema,
})
export const providerPriceFieldsSchema = z.strictObject({
  priceBasis: z.enum(['public_reference', 'reviewed_quote', 'hypothesis']),
  catalogId: text.nullable(),
  unitPrice: z.strictObject({
    amount: decimal,
    currency: z.string().regex(/^[A-Z]{3}$/),
    unit: text,
  }),
  period: enterprisePeriodSchema,
  evidence: providerEvidenceLinkSchema,
})
export const providerApplicationFieldsSchema = z.strictObject({
  channel: z.enum(['public_assessment', 'technical_measurement']),
  status: z.enum(['exact', 'compatible', 'approximate', 'unknown', 'not_applicable']),
  reason: text,
  differences: z.array(text).max(100),
  evidence: providerEvidenceLinkSchema.nullable(),
  assessment: z.strictObject({ score: decimal.nullable(), grade: text.nullable() }).nullable(),
  measurement: z.strictObject({ name: text, value: decimal, unit: text }).nullable(),
})
function domain<T>(check: (v: T) => void) {
  return (v: T, c: z.RefinementCtx) => {
    try {
      check(v)
    } catch (e) {
      c.addIssue({
        code: 'custom',
        message: e instanceof Error ? e.message : '고정 개정이 유효하지 않습니다.',
      })
    }
  }
}
const metadata = { ...enterpriseRevisionSchema.shape, ...enterpriseScopeSchema.shape }
export const providerOfferingRevisionSchema = z
  .strictObject({ ...metadata, ...providerOfferingFieldsSchema.shape })
  .superRefine(domain(assertProviderOfferingRevision))
export const providerPriceRevisionSchema = z
  .strictObject({
    ...metadata,
    ...providerPriceFieldsSchema.shape,
    offeringId: id,
    offeringRevisionId: id,
    binding: providerBindingSchema,
  })
  .superRefine(domain(assertProviderPriceRevision))
export const providerApplicationRevisionSchema = z
  .strictObject({
    ...metadata,
    ...providerApplicationFieldsSchema.shape,
    offeringId: id,
    offeringRevisionId: id,
    binding: providerBindingSchema.nullable(),
  })
  .superRefine(domain(assertProviderApplicationRevision))
export const providerFrozenInputSchema = z
  .strictObject({
    ...metadata,
    offeringId: id,
    offeringRevisionId: id,
    purpose: z.enum(['calculation_input', 'approval_input']),
    quantity: decimal,
    unit: text,
    priceSubtotal: z.strictObject({ amount: decimal, currency: z.string().regex(/^[A-Z]{3}$/) }),
    inputManifest: z.strictObject({
      offering: ref,
      price: ref,
      publicAssessment: ref.nullable(),
      technicalMeasurement: ref.nullable(),
      evidenceBindings: z.array(providerBindingSchema).min(1).max(3),
    }),
    inputManifestHash: hash,
    syntheticDependency: z.boolean(),
  })
  .superRefine(domain(assertProviderFrozenInput))

export const providerOfferingIdentitySchema = z.strictObject({
  ...enterpriseScopeSchema.shape,
  id,
  currentRevisionId: id,
  generation: z.number().int().positive(),
  createdAt: enterpriseRevisionSchema.shape.createdAt,
  createdBy: id,
})
export const providerApplicationHeadSchema = z.strictObject({
  ...enterpriseScopeSchema.shape,
  entityId: id,
  offeringId: id,
  offeringRevisionId: id,
  channel: z.enum(['public_assessment', 'technical_measurement']),
  currentRevisionId: id,
  generation: z.number().int().positive(),
})
