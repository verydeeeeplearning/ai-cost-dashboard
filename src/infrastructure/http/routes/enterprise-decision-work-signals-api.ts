import { enterpriseUuidSchema } from '@/infrastructure/persistence/enterprise-context-schema'
import 'server-only'
import { z } from 'zod'
import { ManageDecisionWorkSignals } from '@/application/enterprise/use-cases/manage-decision-work-signals'
import type { ObservationDependencies } from '@/application/enterprise/use-cases/observations'
import type { ObservationTransactionalPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import { defineRoute, defineMutationRoute, type MutationRouteDependencies } from '../route'
export function createDecisionWorkSignalRoutes(
  d: ObservationDependencies & MutationRouteDependencies<ObservationTransactionalPorts>,
) {
  const service = new ManageDecisionWorkSignals(d),
    base = '/api/organizations/:organizationId/enterprise/work-signals/:workItemId'
  const scope = (organizationId: unknown, dataMode: 'demo' | 'customer') => {
    if (!organizationId || !enterpriseUuidSchema.safeParse(organizationId).success)
      throw new PlatformError('MALFORMED_REQUEST')
    return { organizationId: enterpriseUuidSchema.parse(organizationId), dataMode }
  }
  const item = (id: unknown) => {
    if (!id || !enterpriseUuidSchema.safeParse(id).success)
      throw new PlatformError('MALFORMED_REQUEST')
    return enterpriseUuidSchema.parse(id)
  }
  const query = z.strictObject({ dataMode: z.enum(['demo', 'customer']) })
  const body = z.strictObject({
    dataMode: z.enum(['demo', 'customer']),
    expectedRevisionId: z.uuid(),
    expectedGeneration: z.number().int().positive(),
    deferUntil: z.iso.datetime({ offset: true }),
  })
  return {
    read: defineRoute(
      {
        method: 'GET',
        route: base,
        requires: ['database', 'auth'],
        handle: async (c) => {
          const params = new URL(c.request.url).searchParams
          for (const key of params.keys())
            if (params.getAll(key).length !== 1) throw new PlatformError('MALFORMED_REQUEST')
          const q = query.safeParse(Object.fromEntries(params))
          if (!q.success) throw new PlatformError('MALFORMED_REQUEST')
          return {
            status: 200,
            body: await service.read(
              {
                actor: await d.currentActor.current(),
                requestId: c.requestId,
                now: d.requestNow?.() ?? new Date(),
              },
              {
                scope: scope(c.params.organizationId, q.data.dataMode),
                workItemId: item(c.params.workItemId),
              },
            ),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      d,
    ),
    defer: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/defer`,
        schema: body,
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await service.authorizeReplay(
            c,
            {
              scope: scope(c.params.organizationId, c.body.dataMode),
              workItemId: item(c.params.workItemId),
            },
            c.transaction,
          )
        },
        handle: async (c) => ({
          status: 200,
          body: await service.defer(
            c,
            {
              scope: scope(c.params.organizationId, c.body.dataMode),
              workItemId: item(c.params.workItemId),
              expectedRevisionId: c.body.expectedRevisionId,
              expectedGeneration: c.body.expectedGeneration,
              deferUntil: c.body.deferUntil,
              commandId: c.idempotencyKey!,
            },
            c.transaction,
          ),
          headers: { 'Cache-Control': 'private, no-store' },
        }),
      },
      d,
    ),
  }
}
