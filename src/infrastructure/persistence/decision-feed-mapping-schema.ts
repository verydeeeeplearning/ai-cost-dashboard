import 'server-only'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  assertDecisionFeedMapping,
  assertDecisionFeedMappingFields,
  type DecisionFeedMappingFields,
  type DecisionFeedMappingRevision,
} from '@/domain/enterprise/decision-feed-mapping'
import { assertEnterpriseTimestamp, parseEnterpriseDecimal } from '@/domain/enterprise/context'
const uuid = z.uuid().transform((v) => v.toLowerCase())
const text = z
  .string()
  .min(1)
  .max(512)
  .refine((v) => v.trim().length > 0 && !v.includes('\0') && v.isWellFormed())
const time = z
  .string()
  .superRefine((v, ctx) => {
    try {
      assertEnterpriseTimestamp(v, 'time')
    } catch {
      ctx.addIssue({ code: 'custom', message: '유효한 시각이 필요합니다.' })
    }
  })
  .transform((v) => new Date(v).toISOString())
const decimal = z
  .string()
  .max(40)
  .superRefine((v, ctx) => {
    try {
      parseEnterpriseDecimal(v)
    } catch {
      ctx.addIssue({ code: 'custom', message: '정밀한10진수가 필요합니다.' })
    }
  })
  .transform((v) => parseEnterpriseDecimal(v).toString())
const fields = {
  segments: z
    .array(
      z.strictObject({
        period: z.strictObject({ start: time, end: time, timeZone: text }),
        moneyMinorUnit: decimal,
        quantityMinorUnit: decimal,
        recipients: z
          .array(z.strictObject({ serviceId: uuid, serviceRevisionId: uuid, share: decimal }))
          .max(64)
          .transform((rs) => rs.toSorted((a, b) => (a.serviceId < b.serviceId ? -1 : 1))),
      }),
    )
    .max(32)
    .transform((ss) =>
      ss.toSorted((a, b) => Date.parse(a.period.start) - Date.parse(b.period.start)),
    ),
  reason: z
    .string()
    .trim()
    .min(1)
    .max(2000)
    .refine((v) => !v.includes('\0') && v.isWellFormed()),
  syntheticDependency: z.boolean(),
}
const fieldsSchema = z.strictObject(fields).superRefine((v, ctx) => {
  try {
    assertDecisionFeedMappingFields(v)
  } catch {
    ctx.addIssue({ code: 'custom', message: '기간·비율·배부 단위를 확인해야 합니다.' })
  }
})
export function normalizeDecisionFeedMappingFields(input: unknown): DecisionFeedMappingFields {
  return fieldsSchema.parse(input)
}
const revisionSchema = z
  .strictObject({
    ...fields,
    organizationId: uuid,
    dataMode: z.enum(['demo', 'customer']),
    id: uuid,
    entityId: uuid,
    revisionNo: z.number().int().positive().max(2147483647),
    parentRevisionId: uuid.nullable(),
    schemaVersion: z.literal(1),
    payloadHash: z.string().regex(/^[a-f0-9]{64}$/),
    createdAt: time,
    createdBy: uuid,
    sourceId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/),
    serviceKey: text,
  })
  .superRefine((v, ctx) => {
    try {
      assertDecisionFeedMapping(v)
    } catch {
      ctx.addIssue({ code: 'custom', message: '매핑 개정의 범위와 내용을 확인해야 합니다.' })
    }
  })
export function parseDecisionFeedMappingRevision(input: unknown): DecisionFeedMappingRevision {
  const value = revisionSchema.parse(input),
    { payloadHash, ...body } = value
  if (createHash('sha256').update(canonicalJson(body)).digest('hex') !== payloadHash)
    throw new Error('DECISION_FEED_MAPPING_HASH_MISMATCH')
  return value
}
