import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import { ReadDecisionReview } from '@/application/enterprise/use-cases/read-decision-review'
import type { EnterpriseDecisionApiDependencies } from './enterprise-decisions-api'
import type { EnterpriseObservationUnitOfWork } from '@/application/enterprise/ports/observation-unit-of-work'
import { enterpriseUuidSchema } from '@/infrastructure/persistence/enterprise-context-schema'
import { defineRoute } from '../route'

export type DecisionReviewViewApiDependencies = Omit<
  EnterpriseDecisionApiDependencies,
  'unitOfWork'
> & {
  readonly unitOfWork: EnterpriseObservationUnitOfWork
  readonly requestNow?: () => Date
}
const legacyQuerySchema = z.strictObject({
  dataMode: z.enum(['demo', 'customer']),
  evaluationRunId: enterpriseUuidSchema,
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  paymentClassificationId: enterpriseUuidSchema.optional(),
})
const querySchema = z.union([
  legacyQuerySchema,
  legacyQuerySchema.extend({ contractVersion: z.literal('token-supply-chain/1') }),
])
export function createDecisionReviewViewRoute(deps: DecisionReviewViewApiDependencies) {
  const service = new ReadDecisionReview(deps)
  return defineRoute(
    {
      method: 'GET',
      route: '/api/organizations/:organizationId/enterprise/views/decision-cases/:caseId/review',
      requires: ['database', 'auth'],
      handle: async (c) => {
        const params = new URL(c.request.url).searchParams
        if ([...params.keys()].some((key) => params.getAll(key).length !== 1))
          throw new PlatformError('MALFORMED_REQUEST')
        const query = querySchema.safeParse(Object.fromEntries(params))
        const organizationId = enterpriseUuidSchema.safeParse(c.params.organizationId)
        const caseId = enterpriseUuidSchema.safeParse(c.params.caseId)
        if (!query.success || !organizationId.success || !caseId.success)
          throw new PlatformError('MALFORMED_REQUEST')
        const { dataMode, ...input } = query.data
        return {
          status: 200,
          headers: { 'Cache-Control': 'private, no-store' },
          body: await service.execute(
            {
              actor: await deps.currentActor.current(),
              requestId: c.requestId,
              now: deps.requestNow?.() ?? new Date(),
            },
            {
              scope: { organizationId: organizationId.data.toLowerCase(), dataMode },
              caseId: caseId.data.toLowerCase(),
              ...input,
              evaluationRunId: input.evaluationRunId.toLowerCase(),
            },
          ),
        }
      },
    },
    deps,
  )
}
