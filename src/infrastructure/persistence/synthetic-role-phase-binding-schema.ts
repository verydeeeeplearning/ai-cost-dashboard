import { z } from 'zod'
import { enterpriseUuidSchema, enterprisePeriodSchema } from './enterprise-context-schema'
import { PlatformError } from '@/application/platform/platform-errors'
const reference = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('public') }),
  z.strictObject({
    kind: z.literal('organization'),
    organizationId: enterpriseUuidSchema,
    dataKind: z.enum([
      'project',
      'billing',
      'measurement',
      'value',
      'commercial_contract',
      'price_contract',
      'organization_reference',
    ]),
  }),
])
export const syntheticRolePhaseBindingSchema = z
  .strictObject({
    organizationId: enterpriseUuidSchema,
    dataMode: z.literal('demo'),
    serviceId: enterpriseUuidSchema,
    period: enterprisePeriodSchema,
    operatingRevisionId: enterpriseUuidSchema,
    operatingHash: z.string().regex(/^[a-f0-9]{64}$/),
    phases: z
      .array(
        z.strictObject({
          phase: z.enum(['review', 'accepted_adjustment', 'fallback', 'operations']),
          roleId: z.string().trim().min(1).max(200),
        }),
      )
      .length(4),
    syntheticDependency: z.literal(true),
    dataReferences: z.array(reference).max(1000),
  })
  .superRefine((v, c) => {
    if (
      new Set(v.phases.map((p) => p.phase)).size !== 4 ||
      v.dataReferences.some(
        (r) => r.kind === 'organization' && r.organizationId !== v.organizationId,
      )
    )
      c.addIssue({ code: 'custom', message: '고정 역할 단계와 원천 scope가 일치해야 합니다.' })
  })
export const syntheticRolePhaseBindingCodec = {
  parse(value: unknown) {
    const result = syntheticRolePhaseBindingSchema.safeParse(value)
    if (!result.success) throw new PlatformError('INTEGRITY_VIOLATION')
    return result.data
  },
}
