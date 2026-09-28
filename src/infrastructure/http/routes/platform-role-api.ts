import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import {
  GrantPricePublisher,
  RevokePricePublisher,
  ListPlatformRoles,
  requirePlatformRole,
} from '@/application/platform/use-cases/platform-roles/roles'
import {
  defineRoute,
  defineMutationRoute,
  type MutationRouteDependencies,
  type RouteHandler,
} from '@/infrastructure/http/route'

export type PlatformRoleRouteId = 'R1' | 'R2' | 'R3'
export interface PlatformRoleDependencies extends MutationRouteDependencies<IdentityTransactionalPorts> {
  readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>
}

const changeSchema = z.strictObject({
  role: z.string(),
  reason: z.string(),
})
const querySchema = z
  .strictObject({
    userId: z.uuid().optional(),
    email: z.email().max(254).optional(),
    cursor: z.uuid().optional(),
  })
  .refine((value) => (value.userId === undefined) !== (value.email === undefined))

/** R1~R3는 등록 사용자와 수동 발행자 역할만 관리한다. */
export function createPlatformRoleApiRoutes(
  dependencies: PlatformRoleDependencies,
): Readonly<Record<PlatformRoleRouteId, RouteHandler>> {
  const list = new ListPlatformRoles(dependencies.unitOfWork)
  const grant = new GrantPricePublisher(dependencies.unitOfWork)
  const revoke = new RevokePricePublisher(dependencies.unitOfWork)
  const change = (granted: boolean): RouteHandler =>
    defineMutationRoute(
      {
        method: 'POST',
        route: '/api/platform/roles/:userId/' + (granted ? 'grant' : 'revoke'),
        schema: changeSchema,
        authorizeReplay: (ctx) => {
          if (ctx.transaction === null) throw new PlatformError('INTEGRITY_VIOLATION')
          return requirePlatformRole(
            ctx.transaction,
            ctx,
            granted ? 'platform_role.grant' : 'platform_role.revoke',
            target(ctx.params.userId),
          )
        },
        handle: async (ctx) => ({
          status: 200,
          body: await (granted ? grant : revoke).execute(
            ctx,
            target(ctx.params.userId),
            ctx.body,
            ctx.transaction,
          ),
        }),
      },
      dependencies,
    )
  return {
    R1: defineRoute(
      {
        method: 'GET',
        route: '/api/platform/roles',
        requires: ['database', 'auth'],
        handle: async (ctx) => {
          const actor = await dependencies.currentActor.current()
          if (actor.kind === 'registration_required') throw new PlatformError('ACCOUNT_NOT_READY')
          if (actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
          const context: RequestContext = {
            actor,
            requestId: ctx.requestId,
            now: dependencies.requestNow?.() ?? new Date(),
          }
          ctx.annotate({ actorId: actor.userId })
          const query = querySchema.safeParse(
            Object.fromEntries(new URL(ctx.request.url).searchParams),
          )
          if (!query.success)
            throw new PlatformError('VALIDATION_FAILED', '사용자 ID 또는 정확한 이메일을 입력한다.')
          return { status: 200, body: await list.execute(context, query.data) }
        },
      },
      dependencies,
    ),
    R2: change(true),
    R3: change(false),
  }
}

function target(id: string | readonly string[] | undefined): string {
  if (typeof id !== 'string' || !z.uuid().safeParse(id).success)
    throw new PlatformError('NOT_FOUND')
  return id.toLowerCase()
}
