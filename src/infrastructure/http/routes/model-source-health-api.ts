import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  CatalogTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import { ModelSourceHealth } from '@/application/platform/use-cases/catalog/model-source-health'
import { defineRoute, type MutationRouteDependencies } from '@/infrastructure/http/route'

export function createModelSourceHealthRoute(
  deps: MutationRouteDependencies<CatalogTransactionalPorts> & {
    readonly unitOfWork: UnitOfWork<CatalogTransactionalPorts>
  },
) {
  const health = new ModelSourceHealth(deps.unitOfWork)
  return defineRoute(
    {
      method: 'GET',
      route: '/api/catalog/sources/:sourceId/health',
      requires: ['database', 'auth'],
      handle: async (ctx) => {
        const sourceId = z.uuid().safeParse(ctx.params.sourceId)
        if (!sourceId.success) throw new PlatformError('NOT_FOUND')
        if (new URL(ctx.request.url).searchParams.size !== 0)
          throw new PlatformError('MALFORMED_REQUEST')
        return {
          status: 200,
          body: await health.execute(
            {
              actor: await deps.currentActor.current(),
              requestId: ctx.requestId,
              now: deps.requestNow?.() ?? new Date(),
            },
            sourceId.data,
          ),
          headers: { 'Cache-Control': 'private, no-store' },
        }
      },
    },
    deps,
  )
}
