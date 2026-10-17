import { z } from 'zod'
import {
  assertPaymentClassification,
  type PaymentClassificationDocument,
} from '@/domain/enterprise/payment-classification'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  enterpriseScopeSchema,
  enterpriseUuidSchema,
  enterpriseEvidenceRefSchema,
} from './enterprise-context-schema'
import { investmentDigest, investmentJson } from './enterprise-investment-schema'
export const paymentClassificationLineSchema = z.strictObject({
  contractRevisionId: enterpriseUuidSchema,
  cashEventId: z.string().min(1).max(200),
  phase: z.enum(['initial', 'ongoing', 'unknown']),
  nature: z.enum(['capital', 'operating', 'unknown']),
  evidence: z.array(enterpriseEvidenceRefSchema).min(1).max(100),
  reason: z.string().trim().min(1).max(2000),
})
export const paymentClassificationSchema = z.strictObject({
  ...enterpriseScopeSchema.shape,
  id: enterpriseUuidSchema,
  schemaVersion: z.literal(1),
  policyVersion: z.literal('fixed-payment-classification/1'),
  caseRevisionId: enterpriseUuidSchema,
  evaluationRunId: enterpriseUuidSchema,
  evaluationFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  parentClassificationId: enterpriseUuidSchema.nullable(),
  payloadHash: z.string().regex(/^[a-f0-9]{64}$/),
  lines: z.array(paymentClassificationLineSchema).min(1).max(10000),
  createdAt: z.iso.datetime({ offset: true }),
  createdBy: enterpriseUuidSchema,
  syntheticDependency: z.literal(true),
}) satisfies z.ZodType<PaymentClassificationDocument>
export function paymentClassificationHash(value: PaymentClassificationDocument) {
  const unsigned = investmentJson(value) as Record<string, unknown>
  delete unsigned.payloadHash
  return investmentDigest(unsigned)
}
export function parsePaymentClassification(raw: unknown): PaymentClassificationDocument {
  try {
    const value = paymentClassificationSchema.parse(raw)
    assertPaymentClassification(value)
    if (paymentClassificationHash(value) !== value.payloadHash) throw Error('hash')
    return value
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
}
