import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type { FixedDecisionMacroPolicy } from '@/application/enterprise/dtos/decision-macro-investment'
import {
  enterpriseScopeSchema,
  enterpriseUuidSchema,
  enterprisePeriodSchema,
  enterpriseEvidenceRefSchema,
  enterpriseDecimalSchema,
} from './enterprise-context-schema'
import { investmentCashEventSchema } from './enterprise-investment-schema'
import { assertCashEvents } from '@/domain/enterprise/contract-cash-schedule'
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const input = z.strictObject({
  ...enterpriseScopeSchema.shape,
  currency: z.string().regex(/^[A-Z]{3}$/),
  reviewPeriod: enterprisePeriodSchema,
  baselineRevision: investmentCashEventSchema.shape.originRevision,
  cashBasis: z.enum(['nominal', 'real']),
  rateBasis: z.enum(['nominal', 'real']),
  operatingCostsIncluded: z.boolean(),
  flows: z
    .array(
      investmentCashEventSchema.extend({
        periodIndex: z.number().int().min(0).max(1200).optional(),
      }),
    )
    .max(10000),
  policy: z.discriminatedUnion('kind', [
    z.strictObject({
      version: z.literal(1),
      kind: z.literal('periodic_discrete'),
      rate: enterpriseDecimalSchema.nullable(),
      allowNegativeRate: z.boolean(),
    }),
    z.strictObject({
      version: z.literal(1),
      kind: z.literal('dated_effective_annual'),
      rate: enterpriseDecimalSchema.nullable(),
      allowNegativeRate: z.boolean(),
      originDate: z.iso.date(),
      dayCount: z.literal('actual_365_fixed'),
      timeZone: z.literal('UTC'),
    }),
  ]),
})
const schema = z.strictObject({
  ...enterpriseScopeSchema.shape,
  format: z.literal('ai-cost-dashboard/fixed-macro-discount-policy'),
  version: z.literal(1),
  caseId: enterpriseUuidSchema,
  caseRevisionId: enterpriseUuidSchema,
  evaluationRunId: enterpriseUuidSchema,
  evaluationFingerprint: hash,
  alternativeRevisionId: enterpriseUuidSchema,
  serviceId: enterpriseUuidSchema,
  serviceRevisionId: enterpriseUuidSchema,
  input,
  cashFlowInputHash: hash,
  cashFlowSource: z
    .strictObject({ revisionId: enterpriseUuidSchema, payloadHash: hash })
    .optional(),
  macroEvidence: z.strictObject({ ref: enterpriseEvidenceRefSchema, evidenceHash: hash }),
  adoptionReason: z.string().trim().min(1).max(1000),
  dataReferences: z
    .array(
      z.union([
        z.strictObject({ kind: z.literal('public') }),
        z.strictObject({
          kind: z.literal('organization'),
          organizationId: enterpriseUuidSchema,
          dataKind: z.enum([
            'project',
            'billing',
            'measurement',
            'value',
            'commercial_contract',
            'price_contract',
            'organization_reference',
          ]),
        }),
      ]),
    )
    .min(1)
    .max(1000),
  syntheticDependency: z.literal(true),
})
export const fixedMacroDiscountPolicyCodec = {
  parse(raw: unknown): FixedDecisionMacroPolicy {
    const result = schema.safeParse(raw)
    if (!result.success) throw new PlatformError('INTEGRITY_VIOLATION')
    const body = result.data
    if (
      body.input.organizationId !== body.organizationId ||
      body.input.dataMode !== body.dataMode ||
      body.dataReferences.some(
        (ref) => ref.kind === 'organization' && ref.organizationId !== body.organizationId,
      )
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    assertCashEvents(body, body.input.currency, body.input.flows)
    return body
  },
}
