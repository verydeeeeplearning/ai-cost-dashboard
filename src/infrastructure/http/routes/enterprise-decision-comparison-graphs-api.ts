import 'server-only'
import { z } from 'zod'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { readDecisionComparisonGraphs } from '@/application/enterprise/use-cases/read-decision-comparison-graphs'
import { HydrateDecisionServiceQuality } from '@/application/enterprise/use-cases/hydrate-decision-service-quality'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  enterpriseDataModeSchema,
  enterpriseUuidSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import type { EnterpriseDecisionApiDependencies } from './enterprise-decisions-api'
import { defineRoute, type RouteParams } from '../route'

const querySchema = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  pointId: enterpriseUuidSchema.optional(),
})
function id(params: RouteParams, key: string) {
  const parsed = enterpriseUuidSchema.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data.toLowerCase()
}

export function createDecisionComparisonGraphRoutes(
  dependencies: EnterpriseDecisionApiDependencies,
) {
  const decisions = new EnterpriseDecisions(dependencies)
  return {
    decisionComparisonGraphsRead: defineRoute(
      {
        method: 'GET',
        route:
          '/api/organizations/:organizationId/enterprise/decision-cases/:caseId/evaluations/workflow/:evaluationRunId/comparison-graphs',
        requires: ['database', 'auth'],
        handle: async (context) => {
          const params = new URL(context.request.url).searchParams
          if (new Set(params.keys()).size !== [...params.keys()].length)
            throw new PlatformError('MALFORMED_REQUEST')
          const parsed = querySchema.safeParse(Object.fromEntries(params))
          if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
          const payload = await readDecisionComparisonGraphs(
            decisions,
            {
              actor: await dependencies.currentActor.current(),
              requestId: context.requestId,
              now: dependencies.requestNow?.() ?? new Date(),
            },
            {
              scope: {
                organizationId: id(context.params, 'organizationId'),
                dataMode: parsed.data.dataMode,
              },
              caseId: id(context.params, 'caseId'),
              evaluationRunId: id(context.params, 'evaluationRunId'),
            },
            { now: () => (dependencies.requestNow?.() ?? new Date()).toISOString() },
            new HydrateDecisionServiceQuality({ ...dependencies, workflowReader: decisions }),
          )
          const pointId = parsed.data.pointId?.toLowerCase()
          const points =
            pointId === undefined
              ? payload.table
              : payload.table.filter((point) => point.pointId === pointId)
          if (points.length === 0) throw new PlatformError('NOT_FOUND')
          return {
            status: 200,
            body: {
              ...payload,
              table: points,
              graphs: payload.graphs.map((graph) => ({ ...graph, points })),
            },
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      dependencies,
    ),
  }
}
