import 'server-only'
import { z } from 'zod'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { PlatformError } from '@/application/platform/platform-errors'
import type { ModelPerformanceCompiler } from '@/application/platform/ports/model-performance-compiler'
import type {
  CatalogTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { ModelPerformanceReview } from '@/application/platform/use-cases/model-performance/review-model-performance'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import {
  defineMutationRoute,
  defineRoute,
  type MutationContext,
  type MutationRouteDependencies,
  type RouteContext,
} from '@/infrastructure/http/route'

interface Dependencies extends MutationRouteDependencies<CatalogTransactionalPorts> {
  readonly unitOfWork: UnitOfWork<CatalogTransactionalPorts>
  readonly ids: IdGenerator
  readonly hasher: Hasher
  readonly compiler: ModelPerformanceCompiler
}
const head = z
  .strictObject({ publicationId: z.uuid().nullable(), generation: z.number().int().positive() })
  .nullable()
const reviewFields = {
  expectedHead: head,
  excluded: z
    .array(z.strictObject({ candidateId: z.uuid(), reason: z.string().trim().min(1).max(500) }))
    .max(10_000),
  acknowledgedWarnings: z.array(z.string().max(260)).max(10_000),
}
const reviewSchema = z.strictObject(reviewFields)
const publishSchema = z.strictObject({
  ...reviewFields,
  validationHash: z.string().regex(/^[a-f0-9]{64}$/),
  reviewed: z.boolean(),
})
const withdrawSchema = z.strictObject({
  expectedHead: head,
  replacementPublicationId: z.uuid().nullable(),
  reason: z.string().trim().min(1).max(500),
})
const mappingSchema = z.strictObject({
  candidateId: z.uuid(),
  modelReleaseId: z.string().min(1).max(200),
  modelRevisionId: z.uuid(),
  expectedAliasId: z.uuid().nullable(),
  reason: z.string().trim().min(1).max(500),
})
const scopeSchema = z
  .strictObject({
    scope: z.enum(['public', 'organization']).default('public'),
    organizationId: z.uuid().optional(),
  })
  .refine((value) =>
    value.scope === 'organization'
      ? value.organizationId !== undefined
      : value.organizationId === undefined,
  )
const noStore = { 'Cache-Control': 'private, no-store' }
function param(ctx: RouteContext, key: string) {
  const parsed = z.uuid().safeParse(ctx.params[key])
  if (!parsed.success) throw new PlatformError('NOT_FOUND')
  return parsed.data
}
const contextOf = (ctx: MutationContext<unknown, CatalogTransactionalPorts>): RequestContext => ({
  actor: ctx.actor,
  requestId: ctx.requestId,
  now: ctx.now,
})

/** 성능 검토·발행·철회를 기존 권한·멱등·트랜잭션 경로에 연결한다. */
export function createModelPerformanceManagementRoutes(deps: Dependencies) {
  const service = new ModelPerformanceReview(deps)
  const runPath = '/api/catalog/model-performance/sources/:sourceId/runs/:runId'
  const replay =
    (action: 'edit' | 'publish') => (ctx: MutationContext<unknown, CatalogTransactionalPorts>) =>
      service.authorizeSource(contextOf(ctx), param(ctx, 'sourceId'), action, ctx.transaction)
  return {
    mapping: defineMutationRoute(
      {
        method: 'POST',
        route: '/api/catalog/model-performance/sources/:sourceId/mappings',
        schema: mappingSchema,
        authorizeReplay: replay('edit'),
        handle: async (ctx) => ({
          status: 200,
          headers: noStore,
          body: await service.approveMapping(
            contextOf(ctx),
            { ...ctx.body, sourceId: param(ctx, 'sourceId') },
            ctx.transaction,
          ),
        }),
      },
      deps,
    ),
    validate: defineMutationRoute(
      {
        method: 'POST',
        route: runPath + '/validate',
        schema: reviewSchema,
        idempotencyExempt: true,
        maxBodyBytes: 2 * 1024 * 1024,
        authorizeReplay: replay('edit'),
        handle: async (ctx) => ({
          status: 200,
          headers: noStore,
          body: await service.validate(
            contextOf(ctx),
            { ...ctx.body, sourceId: param(ctx, 'sourceId'), runId: param(ctx, 'runId') },
            ctx.transaction,
          ),
        }),
      },
      deps,
    ),
    publish: defineMutationRoute(
      {
        method: 'POST',
        route: runPath + '/publish',
        schema: publishSchema,
        maxBodyBytes: 2 * 1024 * 1024,
        authorizeReplay: replay('publish'),
        handle: async (ctx) => ({
          status: 201,
          headers: noStore,
          body: await service.publish(
            contextOf(ctx),
            { ...ctx.body, sourceId: param(ctx, 'sourceId'), runId: param(ctx, 'runId') },
            ctx.transaction,
          ),
        }),
      },
      deps,
    ),
    withdraw: defineMutationRoute(
      {
        method: 'POST',
        route:
          '/api/catalog/model-performance/sources/:sourceId/publications/:publicationId/withdraw',
        schema: withdrawSchema,
        authorizeReplay: replay('publish'),
        handle: async (ctx) => ({
          status: 200,
          headers: noStore,
          body: await service.withdraw(
            contextOf(ctx),
            {
              ...ctx.body,
              sourceId: param(ctx, 'sourceId'),
              publicationId: param(ctx, 'publicationId'),
            },
            ctx.transaction,
          ),
        }),
      },
      deps,
    ),
    publication: defineRoute(
      {
        method: 'GET',
        route: '/api/catalog/model-performance/publications/:publicationId',
        requires: ['database'],
        handle: async (ctx) => {
          const query = scopeSchema.safeParse(
            Object.fromEntries(new URL(ctx.request.url).searchParams),
          )
          if (!query.success) throw new PlatformError('MALFORMED_REQUEST')
          const scope: ReferenceScope =
            query.data.scope === 'public'
              ? { kind: 'public' }
              : { kind: 'organization', organizationId: query.data.organizationId! }
          const context = {
            actor:
              scope.kind === 'public'
                ? { kind: 'anonymous' as const }
                : await deps.currentActor.current(),
            requestId: ctx.requestId,
            now: deps.requestNow?.() ?? new Date(),
          }
          return {
            status: 200,
            headers: noStore,
            body: await service.read(context, {
              scope,
              publicationId: param(ctx, 'publicationId'),
            }),
          }
        },
      },
      deps,
    ),
  }
}
