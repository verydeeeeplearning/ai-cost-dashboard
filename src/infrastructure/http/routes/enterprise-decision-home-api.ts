import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import { ReadDecisionHome } from '@/application/enterprise/use-cases/read-decision-home'
import { ManageDecisionWorkItems } from '@/application/enterprise/use-cases/manage-decision-work-items'
import type { ObservationDependencies } from '@/application/enterprise/use-cases/observations'
import type { EnterpriseDecisionApiDependencies } from './enterprise-decisions-api'
import { enterpriseUuidSchema } from '@/infrastructure/persistence/enterprise-context-schema'
import { createDecisionAnalysisServices } from './enterprise-decision-analysis-jobs-api'
import { defineRoute } from '../route'

const querySchema = z.strictObject({
  dataMode: z.enum(['demo', 'customer']),
  filter: z.enum(['all', 'mine', 'unassigned', 'overdue']).default('all'),
  limit: z
    .string()
    .regex(/^[1-9][0-9]?$/)
    .transform(Number)
    .pipe(z.number().max(50))
    .default(25),
  cursor: z.string().min(1).max(2000).optional(),
})
export function createDecisionHomeRoute(
  deps: ObservationDependencies & EnterpriseDecisionApiDependencies,
) {
  const { decisions, jobs } = createDecisionAnalysisServices(deps)
  const service = new ReadDecisionHome({
    ...deps,
    decisions,
    jobs,
    workItems: new ManageDecisionWorkItems(deps),
  })
  return defineRoute(
    {
      method: 'GET',
      route: '/api/organizations/:organizationId/enterprise/views/decision-home',
      requires: ['database', 'auth'],
      handle: async (c) => {
        const params = new URL(c.request.url).searchParams
        if ([...params.keys()].some((key) => params.getAll(key).length !== 1))
          throw new PlatformError('MALFORMED_REQUEST')
        const query = querySchema.safeParse(Object.fromEntries(params)),
          organizationId = enterpriseUuidSchema.safeParse(c.params.organizationId)
        if (!query.success || !organizationId.success) throw new PlatformError('MALFORMED_REQUEST')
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
            { ...input, scope: { organizationId: organizationId.data.toLowerCase(), dataMode } },
          ),
        }
      },
    },
    deps,
  )
}
