import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import {
  EnterpriseReviewExports,
  type EnterpriseReviewExportDependencies,
  type CreateEnterpriseReviewExportInput,
  type PreparedEnterpriseReviewExport,
} from '@/application/enterprise/use-cases/enterprise-review-exports'
import type { EnterpriseReviewExportWritePorts } from '@/application/enterprise/ports/enterprise-review-export'
import {
  enterpriseUuidSchema,
  enterpriseDataModeSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import {
  enterpriseReviewReportKindSchema,
  enterpriseReviewFilterSchema,
  enterpriseReviewPeriodSchema,
} from '@/infrastructure/persistence/enterprise-review-schema'
import { enterpriseReviewExportReceiptSchema } from '@/infrastructure/persistence/enterprise-review-export-schema'
import {
  defineRoute,
  defineMutationRoute,
  type MutationRouteDependencies,
  type RouteParams,
} from '../route'

export interface EnterpriseReviewExportApiDependencies
  extends
    MutationRouteDependencies<EnterpriseReviewExportWritePorts>,
    EnterpriseReviewExportDependencies {}
export const enterpriseReviewExportCommandSchema = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  logicalCommandId: enterpriseUuidSchema,
  kind: enterpriseReviewReportKindSchema,
  runId: enterpriseUuidSchema,
  expectedFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  projection: z.enum(['full', 'restricted']),
  artifactFormat: z.enum(['csv', 'pdf']),
  returnPath: z.string().max(300).optional(),
  returnFilter: enterpriseReviewFilterSchema.optional(),
  returnPeriod: enterpriseReviewPeriodSchema.optional(),
})
const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
} as const
const root = '/api/organizations/:organizationId/enterprise/review-exports'
function id(params: RouteParams, key: string) {
  const parsed = enterpriseUuidSchema.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data
}
export function createEnterpriseReviewExportRoutes(deps: EnterpriseReviewExportApiDependencies) {
  const commands = new EnterpriseReviewExports(deps)
  const context = (c: {
    actor: RequestContext['actor']
    requestId: string
    now: Date
  }): RequestContext => ({ actor: c.actor, requestId: c.requestId, now: c.now })
  const input = (
    params: RouteParams,
    body: z.infer<typeof enterpriseReviewExportCommandSchema>,
  ): CreateEnterpriseReviewExportInput => ({
    ...body,
    scope: { organizationId: id(params, 'organizationId'), dataMode: body.dataMode },
  })
  const read = (download: boolean) =>
    defineRoute(
      {
        method: 'GET',
        route: `${root}/:exportId${download ? '/download' : ''}`,
        requires: ['database', 'auth'],
        handle: async (c) => {
          const query = new URL(c.request.url).searchParams
          if ([...query.keys()].length !== new Set(query.keys()).size)
            throw new PlatformError('MALFORMED_REQUEST')
          const parsed = z
            .strictObject({ dataMode: enterpriseDataModeSchema })
            .safeParse(Object.fromEntries(query))
          if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
          const stored = await commands.read(
            {
              actor: await deps.currentActor.current(),
              requestId: c.requestId,
              now: deps.requestNow?.() ?? new Date(),
            },
            { organizationId: id(c.params, 'organizationId'), dataMode: parsed.data.dataMode },
            id(c.params, 'exportId'),
          )
          return download
            ? {
                status: 200,
                body: null,
                content: stored.artifact.bytes,
                headers: {
                  ...headers,
                  'Content-Type': stored.artifact.mimeType,
                  'Content-Disposition': `attachment; filename="enterprise-review-${stored.receipt.id}.${stored.receipt.artifactFormat}"`,
                  'X-Content-Hash': stored.receipt.contentHash,
                  'X-Fixed-Fingerprint': stored.receipt.fixed.fingerprint,
                  'X-Projection-Hash': stored.receipt.projectionHash,
                  'X-Output-Policy': `${stored.receipt.outputPolicy.version}-${stored.receipt.outputPolicy.projection}`,
                },
              }
            : {
                status: 200,
                body: enterpriseReviewExportReceiptSchema.parse(stored.receipt),
                headers,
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
        schema: enterpriseReviewExportCommandSchema,
        maxBodyBytes: 16384,
        prepare: async (c) => {
          if (c.request.signal.aborted) throw new PlatformError('RUN_INCOMPLETE')
          const prepared = await commands.prepare(context(c), input(c.params, c.body))
          if (c.request.signal.aborted) throw new PlatformError('RUN_INCOMPLETE')
          return prepared
        },
        authorizeReplay: (c) =>
          commands.authorizeReplay(context(c), input(c.params, c.body), c.transaction ?? undefined),
        handle: async (c) => {
          if (c.request.signal.aborted) throw new PlatformError('RUN_INCOMPLETE')
          if (!c.prepared || !c.transaction) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
          const receipt = await commands.commit(
            context(c),
            input(c.params, c.body),
            c.prepared as PreparedEnterpriseReviewExport,
            c.transaction,
          )
          return {
            status: 201,
            body: enterpriseReviewExportReceiptSchema.parse(receipt),
            headers: {
              ...headers,
              Location: `/api/organizations/${receipt.organizationId}/enterprise/review-exports/${receipt.id}?dataMode=${receipt.dataMode}`,
            },
          }
        },
      },
      deps,
    ),
    receiptRead: read(false),
    download: read(true),
  }
}
