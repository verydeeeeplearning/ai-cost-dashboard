import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import { requireOrganization } from '@/application/platform/use-cases/organizations/require-organization'
import type { CurrentActorPort } from '@/application/platform/ports/current-actor'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { CatalogListQuery } from '@/application/platform/ports/catalog-publications'
import type { ServerContainer } from '@/infrastructure/config/server-container'
import { defineRoute, type RouteHandler } from '@/infrastructure/http/route'

const querySchema = z.strictObject({
  limit: z
    .string()
    .regex(/^[1-9][0-9]*$/)
    .transform(Number)
    .pipe(z.number().int().max(100))
    .optional(),
  cursor: z.string().min(1).max(1000).optional(),
  includeWithdrawn: z.enum(['true', 'false']).optional(),
})
function listQuery(request: Request): CatalogListQuery {
  const result = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!result.success) throw new PlatformError('VALIDATION_FAILED', '목록 조건을 확인한다.')
  return {
    limit: result.data.limit ?? 50,
    includeWithdrawn: result.data.includeWithdrawn === 'true',
    ...(result.data.cursor === undefined ? {} : { cursor: result.data.cursor }),
  }
}

/** P1은 공개 자료만 읽고, P14는 현재 구성원 자격을 확인한 뒤 요청 조직 저장소를 만든다. */
export function createPublishedCatalogRoutes(
  container: ServerContainer,
  identity: {
    readonly currentActor: CurrentActorPort
    readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>
  },
): Readonly<Record<'P1' | 'P14', RouteHandler>> {
  return {
    P1: defineRoute(
      {
        method: 'GET',
        route: '/api/catalog/releases',
        requires: ['database'],
        handle: async ({ request }) => {
          if (container.catalog === null) throw new PlatformError('STORAGE_UNAVAILABLE')
          return {
            status: 200,
            body: await container.catalog.readPublishedCatalog.execute(listQuery(request)),
            headers: { 'Cache-Control': 'no-store' },
          }
        },
      },
      container.routes,
    ),
    P14: defineRoute(
      {
        method: 'GET',
        route: '/api/organizations/:organizationId/contracts',
        requires: ['database', 'auth'],
        handle: async (ctx) => {
          const actor = await identity.currentActor.current()
          if (actor.kind === 'registration_required') throw new PlatformError('ACCOUNT_NOT_READY')
          if (actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
          const rawId = ctx.params.organizationId
          if (typeof rawId !== 'string' || !z.uuid().safeParse(rawId).success)
            throw new PlatformError('NOT_FOUND')
          const organizationId = rawId.toLowerCase()
          ctx.annotate({ actorId: actor.userId, organizationId })
          await identity.unitOfWork.run((tx) =>
            requireOrganization(
              tx,
              { actor, requestId: ctx.requestId, now: new Date() },
              organizationId,
              'contract.read',
            ),
          )
          const catalog = container.organizationCatalog(organizationId, actor.userId)
          if (catalog === null) throw new PlatformError('STORAGE_UNAVAILABLE')
          return {
            status: 200,
            body: await catalog.readPublishedCatalog.execute(listQuery(ctx.request)),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      container.routes,
    ),
  }
}
