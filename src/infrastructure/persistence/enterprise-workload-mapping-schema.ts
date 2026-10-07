import 'server-only'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { assertWorkloadRegistration } from '@/domain/enterprise/workload-mapping'
import {
  existingProjectWorkloadSchema,
  serviceWorkloadBindingSchema,
  serviceWorkloadBindingRevisionSchema,
} from './business-service-schema'
import {
  enterpriseRevisionSchema,
  enterpriseEvidenceRefSchema,
  enterpriseDecimalSchema,
  enterpriseUuidSchema,
} from './enterprise-context-schema'
export const workloadRegistrationSchema = z
  .strictObject({
    ...existingProjectWorkloadSchema.shape,
    ...enterpriseRevisionSchema.shape,
    scenarioId: enterpriseUuidSchema,
    scenarioHeadRevisionId: enterpriseUuidSchema,
    sourceInputHash: z.string().regex(/^[a-f0-9]{64}$/),
    quantityBasis: z.literal('declared_assumption'),
    assumptionReason: z.string().trim().min(1).max(2000),
    syntheticDependency: z.literal(true),
  })
  .superRefine((v, c) => {
    try {
      assertWorkloadRegistration(v)
    } catch (e) {
      c.addIssue({ code: 'custom', message: e instanceof Error ? e.message : '잘못된 등록입니다.' })
    }
  })
export const workloadSplitIdentitySchema = serviceWorkloadBindingSchema
export const workloadSplitRevisionSchema = z.strictObject({
  ...serviceWorkloadBindingRevisionSchema.shape,
  kind: z.literal('workload_split_policy'),
  reason: z.string().trim().min(1).max(2000),
  splitPolicyRevisionId: z.null(),
  schemaVersion: z.literal(1),
})
export const workloadAllocationFieldsSchema = z.strictObject({
  serviceId: enterpriseUuidSchema,
  serviceRevisionId: enterpriseUuidSchema,
  quantity: enterpriseDecimalSchema,
  share: enterpriseDecimalSchema,
})
export const workloadBindingFieldsSchema = z.strictObject({
  projectId: enterpriseUuidSchema,
  projectWorkloadId: enterpriseUuidSchema,
  scenarioRevisionId: enterpriseUuidSchema,
  allocations: z.array(workloadAllocationFieldsSchema).max(100),
  unallocatedQuantity: enterpriseDecimalSchema,
  unallocatedShare: enterpriseDecimalSchema,
  evidence: z.array(enterpriseEvidenceRefSchema).min(1).max(1000),
  splitPolicyRevisionId: enterpriseUuidSchema.nullable(),
})
export const workloadSplitFieldsSchema = workloadBindingFieldsSchema
  .omit({ splitPolicyRevisionId: true })
  .extend({ reason: z.string().trim().min(1).max(2000) })
export function workloadMappingHash<T extends { payloadHash: string }>(value: T) {
  return createHash('sha256')
    .update(
      canonicalJson(Object.fromEntries(Object.entries(value).filter(([k]) => k !== 'payloadHash'))),
    )
    .digest('hex')
}
