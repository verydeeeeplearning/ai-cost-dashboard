import { z } from 'zod'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { PlatformError } from '@/application/platform/platform-errors'
import type { FxTransactionalPorts, UnitOfWork } from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import {
  CreateOrganizationFx,
  ReadOrganizationFx,
  ReadPublicFxRevisions,
  SetOrganizationFxPolicy,
} from '@/application/platform/use-cases/fx/exchange-rates'
import { requireOrganization } from '@/application/platform/use-cases/organizations/require-organization'
import {
  defineMutationRoute,
  defineRoute,
  type MutationContext,
  type MutationRouteDependencies,
  type RouteContext,
  type RouteHandler,
} from '@/infrastructure/http/route'

export type ExchangeRateApiRouteId = 'L1' | 'L2' | 'L3' | 'L4'

export interface ExchangeRateApiDependencies extends MutationRouteDependencies<FxTransactionalPorts> {
  readonly unitOfWork: UnitOfWork<FxTransactionalPorts>
  readonly ids: IdGenerator
  readonly hasher: Hasher
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const publicQuery = z.strictObject({
  from: z.string().max(3).default('USD'),
  to: z.string().max(3).default('KRW'),
  asOf: z.string().max(10).optional(),
  limit: z
    .string()
    .regex(/^[1-9][0-9]{0,2}$/)
    .transform(Number)
    .optional(),
})
const manualBody = z.strictObject({
  from: z.string().max(3),
  to: z.string().max(3),
  rate: z.string().max(40),
  asOf: z.string().max(10),
  reason: z.string().max(500),
})
const nullableId = z.string().regex(UUID).nullable()
const policyBody = z.strictObject({ expectedRevisionId: nullableId, revisionId: nullableId })

/**
 * 환율 조회와 조직 환율 정책 경로(L1~L4)다(2C 6-3). L1은 익명으로 공개 개정만 읽고 60초 CDN 캐시를 적용한다. L2는 조직
 * 구성원, L3·L4는 계약 관리 권한(관리자)이 필요하며, 쓰기 경로는 멱등 키와 감사 기록을 같은 트랜잭션에서 처리한다.
 */
export function createExchangeRateApiRoutes(
  dependencies: ExchangeRateApiDependencies,
): Readonly<Record<ExchangeRateApiRouteId, RouteHandler>> {
  const readPublic = new ReadPublicFxRevisions(dependencies.unitOfWork)
  const readOrganization = new ReadOrganizationFx(dependencies.unitOfWork)
  const createManual = new CreateOrganizationFx(dependencies)
  const setPolicy = new SetOrganizationFxPolicy(dependencies.unitOfWork)
  const now = () => dependencies.requestNow?.() ?? new Date()

  return {
    L1: defineRoute(
      {
        method: 'GET',
        route: '/api/exchange-rates',
        requires: ['database'],
        handle: async ({ request }) => {
          const parsed = publicQuery.safeParse(
            Object.fromEntries(new URL(request.url).searchParams),
          )
          if (!parsed.success) throw new PlatformError('VALIDATION_FAILED', '조회 조건을 확인한다.')
          const { from, to, asOf, limit } = parsed.data
          return {
            status: 200,
            body: await readPublic.execute(
              { now: now() },
              {
                from,
                to,
                ...(asOf === undefined ? {} : { asOfUntil: asOf }),
                ...(limit === undefined ? {} : { limit }),
              },
            ),
            headers: { 'Cache-Control': 'public, max-age=0, s-maxage=60' },
          }
        },
      },
      dependencies,
    ),
    L2: defineRoute(
      {
        method: 'GET',
        route: '/api/organizations/:organizationId/exchange-rates',
        requires: ['database', 'auth'],
        handle: async (ctx) => {
          const actor = await dependencies.currentActor.current()
          if (actor.kind === 'registration_required') throw new PlatformError('ACCOUNT_NOT_READY')
          if (actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
          ctx.annotate({ actorId: actor.userId })
          return {
            status: 200,
            body: await readOrganization.execute(
              { actor, requestId: ctx.requestId, now: now() },
              organizationParam(ctx),
            ),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      dependencies,
    ),
    L3: defineMutationRoute<z.infer<typeof manualBody>, FxTransactionalPorts>(
      {
        method: 'POST',
        route: '/api/organizations/:organizationId/exchange-rates',
        schema: manualBody,
        authorizeReplay: (ctx) =>
          requireOrganization(txOf(ctx), ctx, organizationParam(ctx), 'contract.manage'),
        handle: async (ctx) => {
          const result = await createManual.execute(
            requestContext(ctx),
            organizationParam(ctx),
            ctx.body,
            ctx.transaction,
          )
          return { status: result.created ? 201 : 200, body: result }
        },
      },
      dependencies,
    ),
    L4: defineMutationRoute<z.infer<typeof policyBody>, FxTransactionalPorts>(
      {
        method: 'PATCH',
        route: '/api/organizations/:organizationId/exchange-rate-policy',
        schema: policyBody,
        authorizeReplay: (ctx) =>
          requireOrganization(txOf(ctx), ctx, organizationParam(ctx), 'contract.manage'),
        handle: async (ctx) => ({
          status: 200,
          body: await setPolicy.execute(
            requestContext(ctx),
            organizationParam(ctx),
            ctx.body,
            ctx.transaction,
          ),
        }),
      },
      dependencies,
    ),
  }
}

/** 조직 ID는 UUID여야 하고, 형식이 틀리면 존재를 알리지 않도록 404로 응답한다. */
function organizationParam(ctx: Pick<RouteContext, 'params'>): string {
  const value = ctx.params.organizationId
  if (typeof value !== 'string' || !UUID.test(value)) throw new PlatformError('NOT_FOUND')
  return value.toLowerCase()
}

function requestContext<T>(ctx: MutationContext<T, FxTransactionalPorts>): RequestContext {
  return { actor: ctx.actor, requestId: ctx.requestId, now: ctx.now }
}

function txOf<T>(ctx: MutationContext<T, FxTransactionalPorts>): FxTransactionalPorts {
  if (!ctx.transaction) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  return ctx.transaction
}
