import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import { ReadDecisionFollowup } from '@/application/enterprise/use-cases/read-decision-followup'
import type { DecisionReviewViewApiDependencies } from './enterprise-decision-review-view-api'
import { enterpriseUuidSchema } from '@/infrastructure/persistence/enterprise-context-schema'
import { defineRoute } from '../route'

const legacyQuerySchema = z.strictObject({
  dataMode: z.enum(['demo', 'customer']),
  decisionRecordId: enterpriseUuidSchema,
  comparisonId: enterpriseUuidSchema.optional(),
})
const querySchema = z.union([
  legacyQuerySchema,
  z.strictObject({
    dataMode: z.enum(['demo', 'customer']),
    decisionRecordId: enterpriseUuidSchema,
    comparisonId: enterpriseUuidSchema.optional(),
    contractVersion: z.literal('token-supply-chain/1'),
    supplyChainEvaluationId: enterpriseUuidSchema,
    supplyChainFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    alternativeRevisionId: enterpriseUuidSchema,
    observationEvidenceRevisionId: enterpriseUuidSchema.optional(),
  }),
])
export function createDecisionFollowupViewRoute(
  deps: DecisionReviewViewApiDependencies &
    Pick<
      ConstructorParameters<typeof ReadDecisionFollowup>[0],
      'comparisons' | 'attributions' | 'settings'
    >,
) {
  const service = new ReadDecisionFollowup(deps)
  return defineRoute(
    {
      method: 'GET',
      route: '/api/organizations/:organizationId/enterprise/views/decision-cases/:caseId/follow-up',
      requires: ['database', 'auth'],
      handle: async (c) => {
        const params = new URL(c.request.url).searchParams
        if ([...params.keys()].some((key) => params.getAll(key).length !== 1))
          throw new PlatformError('MALFORMED_REQUEST')
        const query = querySchema.safeParse(Object.fromEntries(params)),
          organizationId = enterpriseUuidSchema.safeParse(c.params.organizationId),
          caseId = enterpriseUuidSchema.safeParse(c.params.caseId)
        if (!query.success || !organizationId.success || !caseId.success)
          throw new PlatformError('MALFORMED_REQUEST')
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
              scope: {
                organizationId: organizationId.data.toLowerCase(),
                dataMode: query.data.dataMode,
              },
              caseId: caseId.data.toLowerCase(),
              decisionRecordId: query.data.decisionRecordId.toLowerCase(),
              comparisonId: query.data.comparisonId?.toLowerCase(),
              ...('contractVersion' in query.data
                ? {
                    contractVersion: query.data.contractVersion,
                    supplyChainEvaluationId: query.data.supplyChainEvaluationId.toLowerCase(),
                    supplyChainFingerprint: query.data.supplyChainFingerprint,
                    alternativeRevisionId: query.data.alternativeRevisionId.toLowerCase(),
                    ...(query.data.observationEvidenceRevisionId
                      ? {
                          observationEvidenceRevisionId:
                            query.data.observationEvidenceRevisionId.toLowerCase(),
                        }
                      : {}),
                  }
                : {}),
            },
          ),
        }
      },
    },
    deps,
  )
}
