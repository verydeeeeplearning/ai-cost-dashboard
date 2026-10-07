import 'server-only'
import { z } from 'zod'
import { enterpriseDataModeSchema, enterpriseUuidSchema } from './enterprise-context-schema'
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const scope = { organizationId: enterpriseUuidSchema, dataMode: enterpriseDataModeSchema }
export const enterpriseReviewShareSchema = z
  .strictObject({
    ...scope,
    id: enterpriseUuidSchema,
    exportId: enterpriseUuidSchema,
    createdBy: enterpriseUuidSchema,
    logicalCommandId: enterpriseUuidSchema,
    commandHash: hash,
    createdAt: z.iso.datetime(),
    revokedAt: z.iso.datetime().nullable(),
    revocationEventId: enterpriseUuidSchema.nullable(),
  })
  .superRefine((v, c) => {
    if (
      (v.revokedAt === null) !== (v.revocationEventId === null) ||
      (v.revokedAt !== null && Date.parse(v.revokedAt) < Date.parse(v.createdAt))
    )
      c.addIssue({ code: 'custom', message: '취소 시각과 사건이 일치해야 합니다.' })
  })
export const enterpriseReviewShareEventSchema = z.strictObject({
  ...scope,
  id: enterpriseUuidSchema,
  shareId: enterpriseUuidSchema,
  actorUserId: enterpriseUuidSchema,
  logicalCommandId: enterpriseUuidSchema,
  commandHash: hash,
  action: z.enum(['created', 'revoked']),
  occurredAt: z.iso.datetime(),
})
