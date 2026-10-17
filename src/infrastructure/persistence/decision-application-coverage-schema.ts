import { z } from 'zod'
import {
  assertDecisionApplicationCoverage,
  type DecisionApplicationCoverageDocument,
} from '@/domain/enterprise/decision-application-coverage'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  enterpriseScopeSchema,
  enterpriseUuidSchema,
  enterpriseDecimalSchema,
} from './enterprise-context-schema'
import { investmentDigest, investmentJson } from './enterprise-investment-schema'

export const decisionApplicationCoverageSchema = z.strictObject({
  ...enterpriseScopeSchema.shape,
  id: enterpriseUuidSchema,
  schemaVersion: z.literal(1),
  policyVersion: z.literal('decision-application-coverage/1'),
  serviceId: enterpriseUuidSchema,
  caseId: enterpriseUuidSchema,
  decisionRecordId: enterpriseUuidSchema,
  executionPlanRevisionId: enterpriseUuidSchema,
  executionObservationRevisionId: enterpriseUuidSchema,
  populationId: z.string().min(1).max(200),
  cohortId: z.string().min(1).max(200),
  actualAppliedAt: z.iso.datetime({ offset: true }),
  appliedCount: enterpriseDecimalSchema,
  targetCount: enterpriseDecimalSchema,
  countUnit: z.string().min(1).max(200),
  sourceFactRevisionId: enterpriseUuidSchema,
  sourceId: z.string().min(1).max(200),
  rightsSourceRevisionId: enterpriseUuidSchema,
  sourceRecordKey: z.string().min(1).max(200),
  sourceRevision: z.string().min(1).max(200),
  sourceFactPayloadHash: z.string().regex(/^[a-f0-9]{64}$/),
  producerEventKey: z.string().min(1).max(200),
  syntheticDependency: z.boolean(),
  payloadHash: z.string().regex(/^[a-f0-9]{64}$/),
  createdAt: z.iso.datetime({ offset: true }),
  createdBy: enterpriseUuidSchema,
}) satisfies z.ZodType<DecisionApplicationCoverageDocument>
export function decisionApplicationCoverageHash(value: DecisionApplicationCoverageDocument) {
  const unsigned = investmentJson(value) as Record<string, unknown>
  delete unsigned.payloadHash
  return investmentDigest(unsigned)
}
export function parseDecisionApplicationCoverage(
  raw: unknown,
): DecisionApplicationCoverageDocument {
  try {
    const value = decisionApplicationCoverageSchema.parse(raw)
    assertDecisionApplicationCoverage(value)
    if (decisionApplicationCoverageHash(value) !== value.payloadHash) throw Error('hash')
    return value
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
}
