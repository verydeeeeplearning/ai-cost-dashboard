import 'server-only'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  assertEvidenceRetentionPolicy,
  assertEvidenceRawExpiry,
} from '@/domain/enterprise/evidence-retention'
import { enterpriseScopeSchema, enterpriseUuidSchema } from './enterprise-context-schema'
const hash = z.string().regex(/^[a-f0-9]{64}$/)
export const evidenceRetentionPolicySchema = z
  .strictObject({
    ...enterpriseScopeSchema.shape,
    format: z.literal('ai-cost-dashboard/evidence-retention-policy'),
    version: z.literal(1),
    id: enterpriseUuidSchema,
    captureRevisionId: enterpriseUuidSchema,
    captureHash: hash,
    blobId: enterpriseUuidSchema,
    rawBytesHash: hash,
    byteLength: z.number().int().nonnegative().max(5242880),
    revisionNo: z.number().int().positive(),
    parentRevisionId: enterpriseUuidSchema.nullable(),
    expiresAt: z.string(),
    hold: z.boolean(),
    reasonCode: z.string().regex(/^[A-Z][A-Z0-9_]{0,99}$/),
    createdAt: z.string(),
    createdBy: enterpriseUuidSchema,
    payloadHash: hash,
  })
  .superRefine((value, ctx) => {
    try {
      assertEvidenceRetentionPolicy(value)
    } catch (e) {
      ctx.addIssue({
        code: 'custom',
        message: e instanceof Error ? e.message : '보존 개정을 확인해야 합니다.',
      })
    }
  })
export const evidenceRawExpirySchema = z
  .strictObject({
    ...enterpriseScopeSchema.shape,
    format: z.literal('ai-cost-dashboard/evidence-raw-expiry'),
    version: z.literal(1),
    id: enterpriseUuidSchema,
    blobId: enterpriseUuidSchema,
    rawBytesHash: hash,
    byteLength: z.number().int().nonnegative().max(5242880),
    occurredAt: z.string(),
    createdBy: enterpriseUuidSchema,
    captures: z
      .array(
        z.strictObject({
          captureRevisionId: enterpriseUuidSchema,
          captureHash: hash,
          policyRevisionId: enterpriseUuidSchema,
          policyHash: hash,
        }),
      )
      .min(1)
      .max(1000),
    payloadHash: hash,
  })
  .superRefine((value, ctx) => {
    try {
      assertEvidenceRawExpiry(value)
    } catch (e) {
      ctx.addIssue({
        code: 'custom',
        message: e instanceof Error ? e.message : '만료 사건을 확인해야 합니다.',
      })
    }
  })
export function evidenceRetentionHash(value: { readonly payloadHash: string }): string {
  return createHash('sha256')
    .update(
      canonicalJson(Object.fromEntries(Object.entries(value).filter(([k]) => k !== 'payloadHash'))),
    )
    .digest('hex')
}
