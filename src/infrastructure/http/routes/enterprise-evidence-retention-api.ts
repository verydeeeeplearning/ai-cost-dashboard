import 'server-only'
import { z } from 'zod'
import {
  ManageEvidenceRetention,
  type EvidenceRetentionDependencies,
} from '@/application/enterprise/use-cases/evidence-retention'
import type { EvidenceRetentionWritePorts } from '@/application/enterprise/ports/evidence-retention'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  enterpriseUuidSchema,
  enterpriseDataModeSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import {
  defineRoute,
  defineMutationRoute,
  type MutationRouteDependencies,
  type MutationContext,
  type RouteParams,
} from '../route'
export interface EvidenceRetentionApiDependencies
  extends MutationRouteDependencies<EvidenceRetentionWritePorts>, EvidenceRetentionDependencies {
  readonly retentionWriterEnabled: boolean
}
const policyBody = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  expectedGeneration: z.number().int().nonnegative(),
  expiresAt: z.iso.datetime({ offset: true }),
  hold: z.boolean(),
  reasonCode: z.string().regex(/^[A-Z][A-Z0-9_]{0,99}$/),
})
const expireBody = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  expectedPolicyRevisionId: enterpriseUuidSchema,
})
const query = z.strictObject({ dataMode: enterpriseDataModeSchema })
function id(params: RouteParams, name: string) {
  const value = enterpriseUuidSchema.safeParse(params[name])
  if (!value.success) throw new PlatformError('MALFORMED_REQUEST')
  return value.data
}
export function createEvidenceRetentionRoutes(deps: EvidenceRetentionApiDependencies) {
  const useCase = new ManageEvidenceRetention(deps),
    base = '/api/organizations/:organizationId/enterprise/evidence/captures/:captureRevisionId'
  const scope = (params: RouteParams, dataMode: 'demo' | 'customer') => ({
    organizationId: id(params, 'organizationId'),
    dataMode,
  })
  const authorize = async (
    ctx: MutationContext<{ dataMode: 'demo' | 'customer' }, EvidenceRetentionWritePorts>,
  ) => {
    if (!deps.retentionWriterEnabled) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    if (!ctx.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
    await useCase.authorize(ctx, scope(ctx.params, ctx.body.dataMode), ctx.transaction)
    const capture = await ctx.transaction.evidence.getCapture(
      { scope: 'organization', ...scope(ctx.params, ctx.body.dataMode) },
      id(ctx.params, 'captureRevisionId'),
    )
    if (!capture) throw new PlatformError('NOT_FOUND')
  }
  return {
    retentionRevise: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/retention',
        schema: policyBody,
        authorizeReplay: authorize,
        handle: async (ctx) => {
          await authorize(ctx)
          const value = await useCase.setPolicy(
            ctx,
            scope(ctx.params, ctx.body.dataMode),
            id(ctx.params, 'captureRevisionId'),
            ctx.body,
            ctx.transaction!,
          )
          return { status: 201, body: value, headers: { 'Cache-Control': 'private, no-store' } }
        },
      },
      deps,
    ),
    retentionExpire: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/expiry',
        schema: expireBody,
        authorizeReplay: authorize,
        handle: async (ctx) => {
          await authorize(ctx)
          const value = await useCase.expire(
            ctx,
            scope(ctx.params, ctx.body.dataMode),
            id(ctx.params, 'captureRevisionId'),
            ctx.body.expectedPolicyRevisionId,
            ctx.transaction!,
          )
          return { status: 201, body: value, headers: { 'Cache-Control': 'private, no-store' } }
        },
      },
      deps,
    ),
    retentionRead: defineRoute(
      {
        method: 'GET',
        route: base + '/retention',
        requires: ['database', 'auth'],
        handle: async (ctx) => {
          const params = new URL(ctx.request.url).searchParams
          if ([...params.keys()].some((k) => params.getAll(k).length !== 1))
            throw new PlatformError('MALFORMED_REQUEST')
          const parsed = query.safeParse(Object.fromEntries(params))
          if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
          const body = await useCase.read(
            {
              actor: await deps.currentActor.current(),
              requestId: ctx.requestId,
              now: deps.requestNow?.() ?? new Date(),
            },
            scope(ctx.params, parsed.data.dataMode),
            id(ctx.params, 'captureRevisionId'),
          )
          return { status: 200, body, headers: { 'Cache-Control': 'private, no-store' } }
        },
      },
      deps,
    ),
  }
}
