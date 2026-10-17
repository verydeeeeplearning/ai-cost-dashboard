import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type { FixedSyntheticCloudGpuProfile } from '@/application/enterprise/dtos/public-gpu-profile'
import {
  enterpriseScopeSchema,
  enterpriseUuidSchema as uuid,
  enterprisePeriodSchema,
  enterpriseDecimalSchema,
  enterpriseEvidenceRefSchema,
  enterpriseCostValueSchema,
} from './enterprise-context-schema'

const hash = z.string().regex(/^[a-f0-9]{64}$/),
  text = z.string().min(1).max(2000)
const candidate = z.strictObject({
  id: text,
  title: text,
  hosting: z.literal('cloud_rental'),
  provider: z.literal('AWS'),
  instanceType: z.enum(['p5.4xlarge', 'p5.48xlarge']),
  gpusPerInstance: z.number().int().positive(),
  period: enterprisePeriodSchema,
  instanceCount: enterpriseDecimalSchema,
  billedHoursPerInstance: enterpriseDecimalSchema,
  billingUnit: z.literal('instance_hour'),
  electricityPricing: z.literal('not_separately_priced'),
  reference: z.strictObject({
    revisionId: text,
    itemId: text,
    normalizedHash: hash,
    sourceLocation: z.url(),
    rawBytesHash: hash,
    publishedAt: text,
    retrievedAt: text,
  }),
  available: z.boolean(),
  reasonCode: text.nullable(),
  cost: enterpriseCostValueSchema,
  assumptions: z.array(text).max(100),
  syntheticDependency: z.literal(true),
})
const schema = z
  .strictObject({
    ...enterpriseScopeSchema.shape,
    format: z.literal('ai-cost-dashboard/synthetic-cloud-gpu-profile'),
    version: z.literal(1),
    policyVersion: z.literal('synthetic-company-cloud-gpu/1'),
    caseId: uuid,
    caseRevisionId: uuid,
    evaluationRunId: uuid,
    evaluationFingerprint: hash,
    alternativeRevisionId: uuid,
    profileCandidateId: text,
    serviceId: uuid,
    serviceRevisionId: uuid,
    profile: candidate,
    referenceEvidence: z.strictObject({ ref: enterpriseEvidenceRefSchema, payloadHash: hash }),
    dataReferences: z
      .array(
        z.discriminatedUnion('kind', [
          z.strictObject({ kind: z.literal('public') }),
          z.strictObject({
            kind: z.literal('organization'),
            organizationId: uuid,
            dataKind: z.literal('measurement'),
          }),
        ]),
      )
      .max(10),
    syntheticDependency: z.literal(true),
  })
  .superRefine((v, c) => {
    if (
      v.profile.id !== v.profileCandidateId ||
      v.profile.reference.revisionId !== 'aws-ec2-price-list-tokyo-20261009203134' ||
      v.profile.reference.rawBytesHash !==
        'ef5e6d14a24f6b5141850d81df531aaac5c3c3e22b7e55e1c7033f58f6dcd623' ||
      v.referenceEvidence.ref.scope !== 'public' ||
      v.referenceEvidence.ref.dataType !== 'official_price' ||
      v.dataReferences.some(
        (r) => r.kind === 'organization' && r.organizationId !== v.organizationId,
      )
    )
      c.addIssue({ code: 'custom', message: '명시 회사 설정과 고정 AWS 근거가 일치해야 합니다.' })
  })
export const publicGpuProfileCodec = {
  decode(value: unknown): FixedSyntheticCloudGpuProfile {
    const parsed = schema.safeParse(value)
    if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
    return parsed.data
  },
}
