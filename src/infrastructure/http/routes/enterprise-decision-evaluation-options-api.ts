import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import { ReadDecisionEvaluationOptions } from '@/application/enterprise/use-cases/read-decision-evaluation-options'
import { enterpriseUuidSchema } from '@/infrastructure/persistence/enterprise-context-schema'
import type { EnterpriseDecisionApiDependencies } from './enterprise-decisions-api'
import { defineRoute } from '../route'

const querySchema = z.strictObject({
  dataMode: z.enum(['demo', 'customer']),
  caseRevisionId: enterpriseUuidSchema.optional(),
  limit: z
    .string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .pipe(z.number().int().min(1).max(50))
    .optional(),
  cursor: z.string().min(1).max(2048).optional(),
})

export function createDecisionEvaluationOptionsRoute(
  deps: EnterpriseDecisionApiDependencies & { readonly requestNow?: () => Date },
) {
  const service = new ReadDecisionEvaluationOptions(deps)
  return defineRoute(
    {
      method: 'GET',
      route:
        '/api/organizations/:organizationId/enterprise/decision-cases/:caseId/evaluation-options',
      requires: ['database', 'auth'],
      handle: async (c) => {
        const params = new URL(c.request.url).searchParams
        if ([...params.keys()].some((key) => params.getAll(key).length !== 1))
          throw new PlatformError('MALFORMED_REQUEST')
        const query = querySchema.safeParse(Object.fromEntries(params))
        const organizationId = enterpriseUuidSchema.safeParse(c.params.organizationId),
          caseId = enterpriseUuidSchema.safeParse(c.params.caseId)
        if (!query.success || !organizationId.success || !caseId.success)
          throw new PlatformError('MALFORMED_REQUEST')
        const { dataMode, ...options } = query.data
        return {
          status: 200,
          headers: { 'Cache-Control': 'private, no-store' },
          body: await service.read(
            {
              actor: await deps.currentActor.current(),
              requestId: c.requestId,
              now: deps.requestNow?.() ?? new Date(),
            },
            {
              scope: { organizationId: organizationId.data.toLowerCase(), dataMode },
              caseId: caseId.data.toLowerCase(),
              ...options,
            },
          ),
        }
      },
    },
    deps,
  )
}
