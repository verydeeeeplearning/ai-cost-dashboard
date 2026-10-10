import 'server-only'
import { z } from 'zod'
import {
  AutomaticDecisionWorkflow,
  type AutomaticDecisionWorkflowDependencies,
} from '@/application/enterprise/use-cases/automatic-decision-workflow'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  enterpriseDataModeSchema,
  enterpriseUuidSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import type { EnterpriseDecisionApiDependencies } from './enterprise-decisions-api'
import { defineMutationRoute, type RouteParams } from '../route'
import { createDecisionModelCostRoutes } from './enterprise-decision-model-costs-api'

const bodySchema = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  expectedCaseRevisionId: enterpriseUuidSchema.transform((id) => id.toLowerCase()),
  tcaEvaluations: z
    .array(
      z.strictObject({
        alternativeRevisionId: enterpriseUuidSchema.transform((id) => id.toLowerCase()),
        runId: enterpriseUuidSchema.transform((id) => id.toLowerCase()),
        fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
      }),
    )
    .max(99)
    .default([]),
})
function id(params: RouteParams, key: string) {
  const parsed = enterpriseUuidSchema.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data.toLowerCase()
}
export function createAutomaticDecisionWorkflowRoutes(
  dependencies: EnterpriseDecisionApiDependencies &
    Pick<AutomaticDecisionWorkflowDependencies, 'createDefaultScenario'>,
) {
  const useCase = new AutomaticDecisionWorkflow(dependencies)
  const clock = { now: () => (dependencies.requestNow?.() ?? new Date()).toISOString() }
  const input = (params: RouteParams, body: z.infer<typeof bodySchema>, key: string) => ({
    scope: { organizationId: id(params, 'organizationId'), dataMode: body.dataMode },
    caseId: id(params, 'caseId'),
    expectedCaseRevisionId: body.expectedCaseRevisionId,
    tcaEvaluations: body.tcaEvaluations,
    logicalCommandId: key,
  })
  return {
    ...createDecisionModelCostRoutes(dependencies),
    decisionWorkflowAutomaticFreeze: defineMutationRoute(
      {
        method: 'POST',
        route:
          '/api/organizations/:organizationId/enterprise/decision-cases/:caseId/evaluations/workflow/automatic',
        schema: bodySchema,
        maxBodyBytes: 64000,
        authorizeReplay: async (context) => {
          if (!context.transaction || !context.idempotencyKey)
            throw new PlatformError('INTEGRITY_VIOLATION')
          return useCase.authorizeReplay(
            context,
            input(context.params, context.body, context.idempotencyKey),
            clock,
            context.transaction,
          )
        },
        handle: async (context) => {
          if (!context.transaction || !context.idempotencyKey)
            throw new PlatformError('INTEGRITY_VIOLATION')
          return {
            status: 201,
            body: await useCase.execute(
              context,
              input(context.params, context.body, context.idempotencyKey),
              clock,
              context.transaction,
            ),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      dependencies,
    ),
  }
}
