import { z } from 'zod'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { TokenGenerator } from '@/application/platform/ports/token-generator'
import type { ProjectTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import type { IssuedPublicLinkDto } from '@/application/platform/dtos/sharing'
import {
  IssuePublicLink,
  ListRevisionPublicLinks,
  RevokePublicLink,
  ListOrganizationPublicLinks,
  ViewSharedRevision,
  ExportSharedRevision,
} from '@/application/platform/use-cases/sharing/public-links'
import {
  defineRoute,
  type RouteContext,
  type RouteHandler,
  type RouteResult,
  type MutationContext,
} from '@/infrastructure/http/route'
import { defineProjectMutationRoute, type ProjectApiDependencies } from './project-api'
import { requireRevision } from '@/application/platform/use-cases/calculations/calculation-context'

export type PublicLinkRouteId = 'G1' | 'G2' | 'G3' | 'G4' | 'G5' | 'G6'
export interface PublicLinkApiDependencies extends ProjectApiDependencies {
  readonly tokens: TokenGenerator
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PUBLIC_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
}
export function createPublicLinkApiRoutes(
  d: PublicLinkApiDependencies,
): Readonly<Record<PublicLinkRouteId, RouteHandler>> {
  const list = new ListRevisionPublicLinks(d.unitOfWork),
    issue = new IssuePublicLink(d),
    revoke = new RevokePublicLink(d.unitOfWork),
    organization = new ListOrganizationPublicLinks(d.unitOfWork),
    view = new ViewSharedRevision(d),
    exports = new ExportSharedRevision({ ...d, view })
  const get = (
    route: string,
    work: (context: RequestContext, ctx: RouteContext) => Promise<RouteResult>,
  ) =>
    defineRoute(
      {
        method: 'GET',
        route,
        requires: ['database', 'auth'],
        handle: async (ctx) => {
          const actor = await d.currentActor.current()
          if (actor.kind === 'registration_required') throw new PlatformError('ACCOUNT_NOT_READY')
          if (actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
          ctx.annotate({ actorId: actor.userId })
          return work({ actor, requestId: ctx.requestId, now: d.requestNow?.() ?? new Date() }, ctx)
        },
      },
      d,
    )
  const anonymous = (
    route: string,
    work: (ctx: RouteContext) => Promise<RouteResult>,
  ): RouteHandler => {
    const handler = defineRoute({ method: 'GET', route, requires: ['database'], handle: work }, d)
    return async (request, context) => {
      const response = await handler(request, context)
      for (const [key, value] of Object.entries(PUBLIC_HEADERS)) response.headers.set(key, value)
      return response
    }
  }
  return {
    G1: get('/api/scenario-revisions/:revisionId/public-links', async (context, ctx) => ({
      status: 200,
      body: await list.execute(context, param(ctx, 'revisionId')),
    })),
    G2: defineProjectMutationRoute(
      {
        method: 'POST',
        route: '/api/scenario-revisions/:revisionId/public-links',
        schema: z.strictObject({ acknowledged: z.literal(true) }),
        persistBody: (body) => ({ ...(body as IssuedPublicLinkDto), token: null, url: null }),
        authorizeReplay: (ctx) =>
          requireRevision(txOf(ctx), ctx, param(ctx, 'revisionId'), 'public_link.issue'),
        handle: async (ctx) => ({
          status: 201,
          body: await issue.execute(
            contextOf(ctx),
            param(ctx, 'revisionId'),
            ctx.body.acknowledged,
            new URL(ctx.request.url).origin,
            txOf(ctx),
          ),
        }),
      },
      d,
    ),
    G3: defineProjectMutationRoute(
      {
        method: 'POST',
        route: '/api/public-links/:linkId/revoke',
        schema: z.strictObject({}),
        authorizeReplay: async (ctx) => {
          const orgs =
            ctx.actor.kind === 'user' ? ctx.actor.memberships.map((m) => m.organizationId) : []
          const link = await txOf(ctx).publicLinks.findInOrganizations(param(ctx, 'linkId'), orgs)
          if (!link) throw new PlatformError('NOT_FOUND')
          await requireRevision(txOf(ctx), ctx, link.revisionId, 'public_link.revoke')
        },
        handle: async (ctx) => ({
          status: 200,
          body: await revoke.execute(contextOf(ctx), param(ctx, 'linkId'), txOf(ctx)),
        }),
      },
      d,
    ),
    G4: get('/api/organizations/:organizationId/public-links', async (context, ctx) => {
      const query = z
        .object({
          status: z.enum(['active', 'revoked', 'all']).default('active'),
          limit: z.coerce.number().int().min(1).max(100).default(50),
          cursor: z.string().optional(),
        })
        .safeParse(Object.fromEntries(new URL(ctx.request.url).searchParams))
      if (!query.success) throw new PlatformError('VALIDATION_FAILED')
      return {
        status: 200,
        body: await organization.execute(context, param(ctx, 'organizationId'), query.data),
      }
    }),
    G5: anonymous('/api/shared-revision', async (ctx) => ({
      status: 200,
      body: await view.execute(ctx.request.headers.get('X-Share-Token') ?? ''),
    })),
    G6: anonymous('/api/shared-revision/export', async (ctx) => {
      const format = new URL(ctx.request.url).searchParams.get('format')
      if (format !== 'json' && format !== 'csv') throw new PlatformError('VALIDATION_FAILED')
      const file = await exports.execute(ctx.request.headers.get('X-Share-Token') ?? '', format)
      return {
        status: 200,
        body: null,
        content: file.content,
        headers: {
          'Content-Type': file.mimeType,
          'Content-Disposition': `attachment; filename="${file.fileName}"`,
        },
      }
    }),
  }
}
function param(ctx: RouteContext, name: string): string {
  const value = ctx.params[name]
  if (typeof value !== 'string' || !UUID.test(value)) throw new PlatformError('MALFORMED_REQUEST')
  return value
}
function contextOf<T>(ctx: MutationContext<T, ProjectTransactionalPorts>): RequestContext {
  return { actor: ctx.actor, now: ctx.now, requestId: ctx.requestId }
}
function txOf(ctx: MutationContext<unknown, ProjectTransactionalPorts>): ProjectTransactionalPorts {
  if (!ctx.transaction) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  return ctx.transaction
}
