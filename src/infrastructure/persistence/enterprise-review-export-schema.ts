import 'server-only'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseReviewExportReceipt } from '@/application/enterprise/ports/enterprise-review-export'
import { enterpriseUuidSchema, enterpriseDataModeSchema } from './enterprise-context-schema'
import {
  enterpriseReviewFixedRefSchema,
  enterpriseReviewReportSchema,
} from './enterprise-review-schema'

const hash = z.string().regex(/^[a-f0-9]{64}$/)
const masked = [
  'document',
  'total',
  'difference',
  'rank',
  'ratio',
  'cost',
  'value',
  'constraints',
  'source_details',
]
export const enterpriseReviewExportReceiptSchema = z
  .strictObject({
    format: z.literal('ai-cost-dashboard/enterprise-review-export'),
    version: z.literal(1),
    organizationId: enterpriseUuidSchema,
    dataMode: enterpriseDataModeSchema,
    id: enterpriseUuidSchema,
    actorUserId: enterpriseUuidSchema,
    logicalCommandId: enterpriseUuidSchema,
    commandHash: hash,
    fixed: enterpriseReviewFixedRefSchema,
    engineRefs: z.array(enterpriseReviewFixedRefSchema).min(1).max(10001),
    projectionHash: hash,
    contentHash: hash,
    outputPolicy: enterpriseReviewReportSchema.shape.outputPolicy,
    artifactFormat: z.enum(['csv', 'pdf']),
    storageReference: z.string().max(100),
    returnPosition: enterpriseReviewReportSchema.shape.returnPosition,
    syntheticDependency: z.boolean(),
    createdAt: z.iso.datetime(),
  })
  .superRefine((v, c) => {
    const position = v.returnPosition
    const pathAllowed =
      (v.dataMode === 'demo' && position.path === '/enterprise/synthetic-server/screens/reviews') ||
      new RegExp(
        `^/enterprise/${v.organizationId}/(?:reviews|portfolios|decision-cases|services)(?:/[a-f0-9-]{36})?$`,
      ).test(position.path)
    if (
      !pathAllowed ||
      position.scope.organizationId !== v.organizationId ||
      position.scope.dataMode !== v.dataMode ||
      position.selection.kind !== v.fixed.kind ||
      position.selection.runId !== v.fixed.runId ||
      v.storageReference !== `enterprise-review-export/${v.id}` ||
      !v.engineRefs.some((ref) => canonicalJson(ref) === canonicalJson(v.fixed)) ||
      new Set(v.engineRefs.map((ref) => `${ref.kind}:${ref.runId}`)).size !== v.engineRefs.length ||
      canonicalJson([...v.outputPolicy.maskedFields].sort()) !==
        canonicalJson(v.outputPolicy.projection === 'full' ? [] : [...masked].sort())
    )
      c.addIssue({ code: 'custom', message: '고정 출력·범위·정책·복귀 참조가 일치해야 합니다.' })
  })
export function parseEnterpriseReviewExportReceipt(raw: unknown): EnterpriseReviewExportReceipt {
  const parsed = enterpriseReviewExportReceiptSchema.safeParse(raw)
  if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
  return parsed.data
}
