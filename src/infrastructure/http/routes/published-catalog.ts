import 'server-only'
import { z } from 'zod'
import {
  ReadOrganizationCatalogCurrent,
  ReadReleaseData,
  ReadReleasePrices,
} from '@/application/platform/catalog/read-release-data'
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

type RouteContext = Parameters<Parameters<typeof defineRoute>[0]['handle']>[0]

const IMMUTABLE = 'public, max-age=31536000, immutable'

/**
 * P1·P2는 공개 자료만 읽고, P14·P15·P16은 현재 구성원 자격을 확인한 뒤 요청 조직 저장소를 만든다. P2의 원문은
 * 바뀌지 않으므로 장기 캐시하고, 철회·현재 여부는 캐시하지 않는 P1·A2에서 확인한다. 조직 자료는 캐시하지 않는다.
 */
export function createPublishedCatalogRoutes(
  container: ServerContainer,
  identity: {
    readonly currentActor: CurrentActorPort
    readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>
  },
): Readonly<Record<'P1' | 'P2' | 'P14' | 'P15' | 'P16' | 'P17' | 'P18', RouteHandler>> {
  /** 활성 구성원 자격(contract.read)을 확인하고, 요청 조직과 행위자로 고정한 저장소를 반환한다. */
  async function organizationCatalog(ctx: RouteContext) {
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
    return { organizationId, catalog }
  }
  const releaseIdOf = (ctx: RouteContext) =>
    typeof ctx.params.releaseId === 'string' ? ctx.params.releaseId : ''

  return {
    P17: defineRoute(
      {
        method: 'GET',
        route: '/api/catalog/releases/:releaseId/prices',
        requires: ['database'],
        handle: async (ctx) => {
          if (container.catalog === null) throw new PlatformError('STORAGE_UNAVAILABLE')
          if (new URL(ctx.request.url).search) throw new PlatformError('VALIDATION_FAILED')
          return {
            status: 200,
            body: await new ReadReleasePrices(container.catalog.publications).execute(
              releaseIdOf(ctx),
            ),
            headers: { 'Cache-Control': IMMUTABLE },
          }
        },
      },
      container.routes,
    ),
    P18: defineRoute(
      {
        method: 'GET',
        route: '/api/organizations/:organizationId/contracts/:releaseId/prices',
        requires: ['database', 'auth'],
        handle: async (ctx) => {
          const { catalog } = await organizationCatalog(ctx)
          if (new URL(ctx.request.url).search) throw new PlatformError('VALIDATION_FAILED')
          return {
            status: 200,
            body: await new ReadReleasePrices(catalog.publications).execute(releaseIdOf(ctx)),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      container.routes,
    ),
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
    P2: defineRoute(
      {
        method: 'GET',
        route: '/api/catalog/releases/:releaseId/data',
        requires: ['database'],
        handle: async (ctx) => {
          if (container.catalog === null) throw new PlatformError('STORAGE_UNAVAILABLE')
          return {
            status: 200,
            body: await new ReadReleaseData(container.catalog.publications, {
              kind: 'public',
            }).execute(releaseIdOf(ctx)),
            headers: { 'Cache-Control': IMMUTABLE },
          }
        },
      },
      container.routes,
    ),
    P15: defineRoute(
      {
        method: 'GET',
        route: '/api/organizations/:organizationId/contracts/:releaseId/data',
        requires: ['database', 'auth'],
        handle: async (ctx) => {
          const { organizationId, catalog } = await organizationCatalog(ctx)
          return {
            status: 200,
            body: await new ReadReleaseData(catalog.publications, {
              kind: 'organization',
              organizationId,
            }).execute(releaseIdOf(ctx)),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      container.routes,
    ),
    P16: defineRoute(
      {
        method: 'GET',
        route: '/api/organizations/:organizationId/catalog/current',
        requires: ['database', 'auth'],
        handle: async (ctx) => {
          const { catalog } = await organizationCatalog(ctx)
          if (container.catalog === null) throw new PlatformError('STORAGE_UNAVAILABLE')
          const query = new URL(ctx.request.url).searchParams
          const unknown = [...query.keys()].some((key) => key !== 'publicReleaseId')
          if (unknown) throw new PlatformError('VALIDATION_FAILED', '조회 조건을 확인한다.')
          return {
            status: 200,
            body: await new ReadOrganizationCatalogCurrent({
              publicMetadata: container.catalog.metadata,
              organizationPublications: catalog.publications,
            }).execute(query.get('publicReleaseId')),
            headers: { 'Cache-Control': 'private, no-store' },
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
          const { catalog } = await organizationCatalog(ctx)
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
