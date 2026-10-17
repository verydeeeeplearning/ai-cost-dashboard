import { z } from 'zod'
import type { StoredDecisionValueAttribution } from '@/application/enterprise/dtos/decision-value-attribution'
import { PlatformError } from '@/application/platform/platform-errors'
import { enterpriseUuidSchema as uuid } from './enterprise-context-schema'
import { decisionFollowupBasisSchema } from './decision-followup-schema'
import { investmentDigest, investmentJson } from './enterprise-investment-schema'
const hash = z.string().regex(/^[a-f0-9]{64}$/)
export const decisionValueAttributionSchema = decisionFollowupBasisSchema.extend({
  id: uuid,
  schemaVersion: z.literal(1),
  policyVersion: z.literal('decision-value-attribution/1'),
  caseId: uuid,
  caseRevisionId: uuid,
  decisionRecordId: uuid,
  comparisonId: uuid,
  comparisonPayloadHash: hash,
  valueClaimRevisionId: uuid,
  valueClaimPayloadHash: hash,
  valueEntityId: uuid,
  effectKey: z.string().regex(/^effect:[a-f0-9]{64}$/),
  effectOrigin: z.strictObject({
    sourceEntityId: uuid,
    economicEventId: z.string().min(1).max(1000),
    kind: z.enum([
      'cash_saving',
      'revenue',
      'contribution_margin',
      'capital_released',
      'potential_labor',
    ]),
  }),
  resolution: z.enum(['representative', 'excluded']),
  createdAt: z.iso.datetime({ offset: true }),
  createdBy: uuid,
  payloadHash: hash,
  syntheticDependency: z.boolean(),
  logicalCommandId: z.string().min(1).max(200),
  commandHash: hash,
}) satisfies z.ZodType<StoredDecisionValueAttribution>
export function parseDecisionValueAttribution(raw: unknown): StoredDecisionValueAttribution {
  try {
    const value = decisionValueAttributionSchema.parse(raw),
      unsigned = investmentJson(value) as Record<string, unknown>
    delete unsigned.payloadHash
    if (
      investmentDigest(unsigned) !== value.payloadHash ||
      (value.dataMode === 'demo' && !value.syntheticDependency)
    )
      throw Error('integrity')
    return value
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
}
