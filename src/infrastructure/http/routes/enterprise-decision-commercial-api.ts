import 'server-only'
import { z } from 'zod'
import {
  ReadDecisionCommercialPlan,
  type DecisionCommercialDependencies,
} from '@/application/enterprise/use-cases/read-decision-commercial-plan'
import { RefreshSyntheticCommercialRevenue } from '@/application/enterprise/use-cases/refresh-synthetic-commercial-revenue'
import type { EnterpriseObservationApiDependencies } from './enterprise-observations-api'
import { defineRoute, defineMutationRoute } from '../route'
import { PlatformError } from '@/application/platform/platform-errors'
import { enterpriseUuidSchema as uuid } from '@/infrastructure/persistence/enterprise-context-schema'

export type DecisionCommercialApiDependencies = EnterpriseObservationApiDependencies &
  Pick<DecisionCommercialDependencies, 'resolveSyntheticRevenueBinding' | 'requestNow'>
const query = z.strictObject({
  dataMode: z.enum(['demo', 'customer']),
  revenueRevisionId: uuid.optional(),
  recognitionPolicy: z.enum(['service_period', 'cash_received']).default('service_period'),
})
const body = z.strictObject({
  dataMode: z.enum(['demo', 'customer']),
  feedKey: z.enum(['standard', 'refund']),
  recognitionPolicy: z.enum(['service_period', 'cash_received']).default('service_period'),
  datasetId: uuid.optional(),
  expectedRevisionId: uuid.nullable(),
  expectedGeneration: z.number().int().nonnegative(),
})
const route = '/api/organizations/:organizationId/enterprise/views/commercial-plans/:planRevisionId'
function identity(params: Readonly<Record<string, string | string[]>>) {
  const organizationId = uuid.safeParse(params.organizationId),
    planRevisionId = uuid.safeParse(params.planRevisionId)
  if (!organizationId.success || !planRevisionId.success)
    throw new PlatformError('MALFORMED_REQUEST')
  return {
    organizationId: organizationId.data.toLowerCase(),
    planRevisionId: planRevisionId.data.toLowerCase(),
  }
}
export function createDecisionCommercialRoutes(deps: DecisionCommercialApiDependencies) {
  const reader = new ReadDecisionCommercialPlan(deps),
    refresh = new RefreshSyntheticCommercialRevenue(deps)
  return {
    read: defineRoute(
      {
        method: 'GET',
        route,
        requires: ['database', 'auth'],
        handle: async (c) => {
          const params = new URL(c.request.url).searchParams
          if ([...params.keys()].some((key) => params.getAll(key).length !== 1))
            throw new PlatformError('MALFORMED_REQUEST')
          const input = query.safeParse(Object.fromEntries(params)),
            ids = identity(c.params)
          if (!input.success) throw new PlatformError('MALFORMED_REQUEST')
          const { dataMode, ...fields } = input.data
          return {
            status: 200,
            headers: { 'Cache-Control': 'private, no-store' },
            body: await reader.execute(
              {
                actor: await deps.currentActor.current(),
                now: deps.requestNow?.() ?? new Date(),
                requestId: c.requestId,
              },
              {
                ...fields,
                planRevisionId: ids.planRevisionId,
                scope: { organizationId: ids.organizationId, dataMode },
              },
            ),
          }
        },
      },
      deps,
    ),
    refresh: defineMutationRoute(
      {
        method: 'POST',
        route: `${route}/synthetic-revenue`,
        schema: body,
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          const ids = identity(c.params)
          await refresh.authorizeReplay(
            c,
            {
              ...c.body,
              planRevisionId: ids.planRevisionId,
              scope: { organizationId: ids.organizationId, dataMode: c.body.dataMode },
            },
            c.transaction,
          )
        },
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          const ids = identity(c.params)
          return {
            status: 201,
            body: await refresh.execute(
              c,
              {
                ...c.body,
                planRevisionId: ids.planRevisionId,
                scope: { organizationId: ids.organizationId, dataMode: c.body.dataMode },
              },
              c.transaction,
            ),
          }
        },
      },
      deps,
    ),
  }
}
