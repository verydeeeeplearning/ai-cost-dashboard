import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  evaluateContractTransitionTimeline,
  type ContractTransitionRecognitionRevision,
} from '@/domain/enterprise/contract-transition-timeline'
import type { CommercialContractRevision } from '@/domain/enterprise/commercial-contract'
import {
  enterpriseScopeSchema,
  enterpriseRevisionSchema,
  enterpriseUuidSchema,
  enterprisePeriodSchema,
} from './enterprise-context-schema'
import { investmentDigest, investmentJson } from './enterprise-investment-schema'

export const contractRecognitionFieldsSchema = z.strictObject({
  method: z.enum(['as_reported', 'calendar_days', 'equal_months']),
  lines: z
    .array(
      z.strictObject({
        cashEventId: z.string().min(1).max(200),
        servicePeriod: enterprisePeriodSchema,
        inclusion: z.enum(['included', 'excluded']),
        exclusionReason: z.string().min(1).max(2000).nullable(),
      }),
    )
    .max(10000),
})
export const contractRecognitionPolicySchema = z.strictObject({
  ...enterpriseScopeSchema.shape,
  ...enterpriseRevisionSchema.shape,
  schemaVersion: z.literal(1),
  contractRevision: z.strictObject({
    entityId: enterpriseUuidSchema,
    revisionId: enterpriseUuidSchema,
  }),
  provenance: z.strictObject({
    sourceKind: z.enum(['synthetic_fixture', 'user_assumption']),
    syntheticDependency: z.literal(true),
  }),
  ...contractRecognitionFieldsSchema.shape,
}) satisfies z.ZodType<ContractTransitionRecognitionRevision>

export function contractRecognitionPolicyHash(value: ContractTransitionRecognitionRevision) {
  const unsigned = investmentJson(value) as Record<string, unknown>
  delete unsigned.payloadHash
  return investmentDigest(unsigned)
}
export function parseContractRecognitionPolicy(
  raw: unknown,
): ContractTransitionRecognitionRevision {
  try {
    const value = contractRecognitionPolicySchema.parse(raw)
    if (contractRecognitionPolicyHash(value) !== value.payloadHash) throw Error('hash')
    return value
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
}
export function requireContractRecognitionMatch(
  policy: ContractTransitionRecognitionRevision,
  contract: CommercialContractRevision,
) {
  try {
    if (policy.createdAt !== contract.createdAt || policy.createdBy !== contract.createdBy)
      throw Error('fixed metadata')
    evaluateContractTransitionTimeline({
      ...contract,
      period: contract.effectivePeriod,
      asOf: contract.effectivePeriod.start,
      keep: [{ contract, recognition: policy }],
      change: [{ contract, recognition: policy }],
    })
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
}
