import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import { EnterpriseReviewShares } from '@/application/enterprise/use-cases/enterprise-review-shares'
import type { EnterpriseReviewExportApiDependencies } from './enterprise-review-exports-api'
import {
  enterpriseDataModeSchema,
  enterpriseUuidSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import { enterpriseReviewShareSchema } from '@/infrastructure/persistence/enterprise-review-share-schema'
import { defineRoute, defineMutationRoute, type RouteParams } from '@/infrastructure/http/route'
const scopeBody = { dataMode: enterpriseDataModeSchema, logicalCommandId: enterpriseUuidSchema }
const createSchema = z.strictObject({
  ...scopeBody,
  exportId: enterpriseUuidSchema,
  expectedContentHash: z.string().regex(/^[a-f0-9]{64}$/),
})
const revokeSchema = z.strictObject(scopeBody)
const root = '/api/organizations/:organizationId/enterprise/review-shares'
const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
} as const
function id(params: RouteParams, key: string) {
  const p = enterpriseUuidSchema.safeParse(params[key])
  if (!p.success) throw new PlatformError('MALFORMED_REQUEST')
  return p.data
}
function context(c: {
  actor: RequestContext['actor']
  requestId: string
  now: Date
}): RequestContext {
  return { actor: c.actor, requestId: c.requestId, now: c.now }
}
export function createEnterpriseReviewShareRoutes(deps: EnterpriseReviewExportApiDependencies) {
  const commands = new EnterpriseReviewShares(deps)
  const read = (download: boolean) =>
    defineRoute(
      {
        method: 'GET',
        route: `${root}/:shareId${download ? '/download' : ''}`,
        requires: ['database', 'auth'],
        handle: async (c) => {
          const q = new URL(c.request.url).searchParams,
            p = z
              .strictObject({ dataMode: enterpriseDataModeSchema })
              .safeParse(Object.fromEntries(q))
          if (!p.success || new Set(q.keys()).size !== [...q.keys()].length)
            throw new PlatformError('MALFORMED_REQUEST')
          const result = await commands.read(
            {
              actor: await deps.currentActor.current(),
              requestId: c.requestId,
              now: deps.requestNow?.() ?? new Date(),
            },
            { organizationId: id(c.params, 'organizationId'), dataMode: p.data.dataMode },
            id(c.params, 'shareId'),
            download,
          )
          if (!download)
            return {
              status: 200,
              body: {
                share: enterpriseReviewShareSchema.parse(result.share),
                receipt: result.stored?.receipt ?? null,
              },
              headers,
            }
          if (!result.stored) throw new PlatformError('NOT_FOUND')
          return {
            status: 200,
            body: null,
            content: result.stored.artifact.bytes,
            headers: {
              ...headers,
              'Content-Type': result.stored.artifact.mimeType,
              'Content-Disposition': `attachment; filename="enterprise-review-${result.stored.receipt.id}.${result.stored.receipt.artifactFormat}"`,
              'X-Content-Hash': result.stored.receipt.contentHash,
              'X-Fixed-Fingerprint': result.stored.receipt.fixed.fingerprint,
              'X-Projection-Hash': result.stored.receipt.projectionHash,
              'X-Output-Policy': `${result.stored.receipt.outputPolicy.version}-${result.stored.receipt.outputPolicy.projection}`,
            },
          }
        },
      },
      deps,
    )
  return {
    create: defineMutationRoute(
      {
        method: 'POST',
        route: root,
        schema: createSchema,
        maxBodyBytes: 4096,
        authorizeReplay: (c) => {
          if (!c.transaction) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
          return commands.authorizeCreateReplay(
            context(c),
            {
              ...c.body,
              scope: { organizationId: id(c.params, 'organizationId'), dataMode: c.body.dataMode },
            },
            c.transaction,
          )
        },
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
          const share = await commands.create(
            context(c),
            {
              ...c.body,
              scope: { organizationId: id(c.params, 'organizationId'), dataMode: c.body.dataMode },
            },
            c.transaction,
          )
          return { status: 201, body: enterpriseReviewShareSchema.parse(share), headers }
        },
      },
      deps,
    ),
    revoke: defineMutationRoute(
      {
        method: 'POST',
        route: `${root}/:shareId/revoke`,
        schema: revokeSchema,
        maxBodyBytes: 4096,
        authorizeReplay: (c) => {
          if (!c.transaction) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
          return commands.authorizeRevokeReplay(
            context(c),
            { organizationId: id(c.params, 'organizationId'), dataMode: c.body.dataMode },
            id(c.params, 'shareId'),
            c.transaction,
          )
        },
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
          const share = await commands.revoke(
            context(c),
            { organizationId: id(c.params, 'organizationId'), dataMode: c.body.dataMode },
            id(c.params, 'shareId'),
            c.body.logicalCommandId,
            c.transaction,
          )
          return { status: 200, body: enterpriseReviewShareSchema.parse(share), headers }
        },
      },
      deps,
    ),
    read: read(false),
    download: read(true),
  }
}
