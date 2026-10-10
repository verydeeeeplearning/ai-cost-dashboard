import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import { ReadDecisionCostReconciliation } from '@/application/enterprise/use-cases/read-decision-cost-reconciliation'
import {
  enterpriseDataModeSchema,
  enterpriseUuidSchema,
  enterprisePeriodSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import { defineRoute } from '../route'
import type { EnterpriseServiceApiDependencies } from './enterprise-services-api'

const querySchema = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  start: z.string(),
  end: z.string(),
  timeZone: z.string(),
})
export function createDecisionCostReconciliationRoutes(d: EnterpriseServiceApiDependencies) {
  const reader = new ReadDecisionCostReconciliation(d)
  return {
    read: defineRoute(
      {
        method: 'GET',
        route:
          '/api/organizations/:organizationId/enterprise/services/:serviceId/cost-reconciliation',
        requires: ['database', 'auth'],
        handle: async (c) => {
          const search = new URL(c.request.url).searchParams,
            query = querySchema.safeParse(Object.fromEntries(search))
          const organizationId = enterpriseUuidSchema.safeParse(c.params.organizationId),
            serviceId = enterpriseUuidSchema.safeParse(c.params.serviceId)
          if (
            !query.success ||
            !organizationId.success ||
            !serviceId.success ||
            new Set(search.keys()).size !== [...search.keys()].length
          )
            throw new PlatformError('MALFORMED_REQUEST')
          const { dataMode, ...candidatePeriod } = query.data,
            period = enterprisePeriodSchema.safeParse(candidatePeriod)
          if (!period.success) throw new PlatformError('MALFORMED_REQUEST')
          const body = await reader.execute(
            {
              actor: await d.currentActor.current(),
              requestId: c.requestId,
              now: d.requestNow?.() ?? new Date(),
            },
            {
              scope: { organizationId: organizationId.data.toLowerCase(), dataMode },
              serviceId: serviceId.data.toLowerCase(),
              period: period.data,
            },
          )
          return { status: 200, body, headers: { 'Cache-Control': 'private, no-store' } }
        },
      },
      d,
    ),
  }
}
