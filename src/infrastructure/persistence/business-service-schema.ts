import 'server-only'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  assertBusinessService,
  assertBusinessServiceRevision,
  type BusinessServiceRevision,
} from '@/domain/enterprise/business-service'
import type { ServiceWorkloadBindingRevision } from '@/domain/enterprise/service-workload-binding'
import { assertServiceWorkloadBinding } from '@/domain/enterprise/service-workload-binding'
import { assertEnterpriseRevision, type EnterpriseRevision } from '@/domain/enterprise/revision'
import {
  enterpriseDecimalSchema,
  enterpriseEvidenceRefSchema,
  enterprisePeriodSchema,
  enterpriseQuantitySchema,
  enterpriseRevisionSchema,
  enterpriseScopeSchema,
  enterpriseUuidSchema,
} from './enterprise-context-schema'

function domainCheck<T>(assert: (value: T) => void) {
  return (value: T, ctx: z.RefinementCtx): void => {
    try {
      assert(value)
    } catch (error) {
      ctx.addIssue({
        code: 'custom',
        message: error instanceof Error ? error.message : '유효하지 않은 자료입니다.',
      })
    }
  }
}
export const businessServiceSchema = z
  .strictObject({
    ...enterpriseScopeSchema.shape,
    id: enterpriseUuidSchema,
    currentRevisionId: enterpriseUuidSchema.nullable(),
    generation: z.number().int().nonnegative(),
    createdAt: z.string(),
    updatedAt: z.string(),
    createdBy: enterpriseUuidSchema,
    archivedAt: z.string().nullable(),
  })
  .superRefine(domainCheck(assertBusinessService))

export const businessServiceRevisionSchema = z
  .strictObject({
    ...enterpriseRevisionSchema.shape,
    ...enterpriseScopeSchema.shape,
    schemaVersion: z.literal(1),
    name: z.string().min(1).max(100),
    purpose: z.string().min(1).max(2000),
    ownerRole: z.string().min(1).max(200),
    organizationalUnitId: enterpriseUuidSchema.nullable(),
    consumerScope: z.string().min(1).max(1000),
    lifecycleState: z.enum(['proposed', 'active', 'suspended', 'retired']),
    effectivePeriod: enterprisePeriodSchema,
    outcomeDefinitionRevisionIds: z.array(enterpriseUuidSchema).max(100),
    operatingModelRevisionId: enterpriseUuidSchema.nullable(),
    requirementRevisionId: enterpriseUuidSchema.nullable(),
  })
  .superRefine(domainCheck(assertBusinessServiceRevision))

export const serviceWorkloadBindingSchema = z
  .strictObject({
    ...businessServiceSchema.shape,
    projectId: enterpriseUuidSchema,
    projectWorkloadId: enterpriseUuidSchema,
    scenarioRevisionId: enterpriseUuidSchema,
  })
  .superRefine(domainCheck(assertServiceWorkloadBinding))

export const existingProjectWorkloadSchema = z.strictObject({
  ...enterpriseScopeSchema.shape,
  projectId: enterpriseUuidSchema,
  projectWorkloadId: enterpriseUuidSchema,
  scenarioRevisionId: enterpriseUuidSchema,
  templateWorkloadId: z.string().min(1).max(200),
  quantity: enterpriseQuantitySchema,
})

export const serviceWorkloadBindingRevisionSchema = z
  .strictObject({
    ...enterpriseRevisionSchema.shape,
    ...enterpriseScopeSchema.shape,
    schemaVersion: z.literal(1),
    projectId: enterpriseUuidSchema,
    projectWorkloadId: enterpriseUuidSchema,
    scenarioRevisionId: enterpriseUuidSchema,
    templateWorkloadId: z.string().min(1).max(200),
    sourceQuantity: enterpriseQuantitySchema,
    splitPolicyRevisionId: enterpriseUuidSchema.nullable(),
    allocations: z
      .array(
        z.strictObject({
          ...enterpriseScopeSchema.shape,
          serviceId: enterpriseUuidSchema,
          serviceRevisionId: enterpriseUuidSchema,
          quantity: enterpriseDecimalSchema,
          share: enterpriseDecimalSchema,
        }),
      )
      .max(100),
    unallocatedQuantity: enterpriseDecimalSchema,
    unallocatedShare: enterpriseDecimalSchema,
    evidence: z.array(enterpriseEvidenceRefSchema).min(1).max(1000),
  })
  .superRefine(domainCheck(assertEnterpriseRevision))

function revisionHash(revision: EnterpriseRevision): string {
  const payload = Object.fromEntries(
    Object.entries(revision).filter(([key]) => key !== 'payloadHash'),
  )
  return createHash('sha256').update(canonicalJson(payload)).digest('hex')
}

/** payloadHash만 제외한 전체 typed 개정이며 배열 순서는 유지합니다. */
export function computeBusinessServiceRevisionHash(revision: BusinessServiceRevision): string {
  return revisionHash(businessServiceRevisionSchema.parse(revision))
}
export function computeServiceWorkloadBindingHash(
  revision: ServiceWorkloadBindingRevision,
): string {
  return revisionHash(serviceWorkloadBindingRevisionSchema.parse(revision))
}
