import { z } from 'zod'
import { enterpriseUuidSchema } from './enterprise-context-schema'
import type { DecisionCostScopeBinding } from '@/application/enterprise/dtos/decision-cost-scope-binding'
import { PlatformError } from '@/application/platform/platform-errors'
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const schema = z.strictObject({
  organizationId: enterpriseUuidSchema,
  dataMode: z.literal('demo'),
  format: z.literal('ai-cost-dashboard/decision-cost-scope-binding'),
  version: z.literal(1),
  serviceId: enterpriseUuidSchema,
  originalSnapshotLedgerRevisionId: enterpriseUuidSchema,
  originalSnapshotHash: hash,
  derivedBoundaryRevisionId: enterpriseUuidSchema,
  derivedBoundaryHash: hash,
  derivedLedgerRevisionId: enterpriseUuidSchema,
  derivedLedgerHash: hash,
  settingsEvidenceRevisionId: enterpriseUuidSchema,
  settingsEvidenceHash: hash,
  settingsSourceRevisionId: enterpriseUuidSchema,
  profileHash: hash,
  partialScope: z.literal('model_api_usage_only'),
  periodComplete: z.boolean(),
  includedSourceIds: z
    .array(z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/))
    .length(1)
    .optional(),
  syntheticDependency: z.literal(true),
})
export const decisionCostScopeBindingCodec = {
  parse(value: unknown): DecisionCostScopeBinding {
    const result = schema.safeParse(value)
    if (!result.success) throw new PlatformError('INTEGRITY_VIOLATION')
    return result.data
  },
}
