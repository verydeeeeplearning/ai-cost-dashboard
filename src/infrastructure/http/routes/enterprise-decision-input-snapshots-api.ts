import 'server-only'
import { z } from 'zod'
import { ReadDecisionServiceInputSnapshot } from '@/application/enterprise/use-cases/read-decision-service-input-snapshot'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  enterpriseDataModeSchema,
  enterpriseUuidSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import { defineRoute } from '../route'
import type { EnterpriseServiceApiDependencies } from './enterprise-services-api'
export function createDecisionServiceInputSnapshotRoutes(d: EnterpriseServiceApiDependencies) {
  const reader = new ReadDecisionServiceInputSnapshot(d.unitOfWork, d.hasher)
  return {
    read: defineRoute(
      {
        method: 'GET',
        route:
          '/api/organizations/:organizationId/enterprise/services/:serviceId/decision-input-snapshots/:ledgerRevisionId',
        requires: ['database', 'auth'],
        handle: async (c) => {
          const search = new URL(c.request.url).searchParams,
            query = z
              .strictObject({ dataMode: enterpriseDataModeSchema })
              .safeParse(Object.fromEntries(search)),
            params = z
              .strictObject({
                organizationId: enterpriseUuidSchema,
                serviceId: enterpriseUuidSchema,
                ledgerRevisionId: enterpriseUuidSchema,
              })
              .safeParse(c.params)
          if (
            !query.success ||
            !params.success ||
            new Set(search.keys()).size !== [...search.keys()].length
          )
            throw new PlatformError('MALFORMED_REQUEST')
          const { organizationId, serviceId, ledgerRevisionId } = params.data
          const body = await reader.execute(
            {
              actor: await d.currentActor.current(),
              requestId: c.requestId,
              now: d.requestNow?.() ?? new Date(),
            },
            {
              scope: {
                organizationId: organizationId.toLowerCase(),
                dataMode: query.data.dataMode,
              },
              serviceId: serviceId.toLowerCase(),
              ledgerRevisionId: ledgerRevisionId.toLowerCase(),
            },
          )
          return { status: 200, body, headers: { 'Cache-Control': 'private, no-store' } }
        },
      },
      d,
    ),
  }
}
