import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import { ReadDecisionFactImpacts } from '@/application/enterprise/use-cases/read-decision-fact-impacts'
import {
  enterpriseDataModeSchema,
  enterpriseUuidSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import { defineRoute } from '../route'
import type { EnterpriseDecisionApiDependencies } from './enterprise-decisions-api'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'

const schema = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  sourceId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/),
  sourceRecordKey: z.string().min(1).max(512),
  sourceRevision: z.string().min(1).max(512),
})
export function createDecisionFactImpactRoutes(d: EnterpriseDecisionApiDependencies) {
  const reader = new ReadDecisionFactImpacts(d.unitOfWork, d.hasher, new EnterpriseDecisions(d))
  return {
    read: defineRoute(
      {
        method: 'GET',
        route: '/api/organizations/:organizationId/enterprise/facts/impacts',
        requires: ['database', 'auth'],
        handle: async (c) => {
          const search = new URL(c.request.url).searchParams,
            query = schema.safeParse(Object.fromEntries(search)),
            org = enterpriseUuidSchema.safeParse(c.params.organizationId)
          if (
            new Set(search.keys()).size !== [...search.keys()].length ||
            !query.success ||
            !org.success
          )
            throw new PlatformError('MALFORMED_REQUEST')
          const { dataMode, sourceId, ...key } = query.data
          const body = await reader.execute(
            {
              actor: await d.currentActor.current(),
              requestId: c.requestId,
              now: d.requestNow?.() ?? new Date(),
            },
            { scope: { organizationId: org.data.toLowerCase(), dataMode }, sourceId, key },
          )
          return { status: 200, body, headers: { 'Cache-Control': 'private, no-store' } }
        },
      },
      d,
    ),
  }
}
