import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type { CurrentActorPort } from '@/application/platform/ports/current-actor'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseReviewReportRequest } from '@/application/enterprise/ports/enterprise-review-reader'
import {
  ListEnterpriseReviews,
  type EnterpriseReviewDependencies,
} from '@/application/enterprise/use-cases/list-enterprise-reviews'
import { ExportPortfolioReview } from '@/application/enterprise/use-cases/export-portfolio-review'
import {
  enterpriseReviewReportSchema,
  enterpriseReviewFilterSchema,
  enterpriseReviewPeriodSchema,
  enterpriseReviewReportKindSchema,
  enterpriseReviewReportQuerySchema,
} from '@/infrastructure/persistence/enterprise-review-schema'
import {
  enterpriseUuidSchema,
  enterpriseDataModeSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import { defineRoute, type RouteDependencies, type RouteParams } from '../route'
export interface EnterpriseReviewApiDependencies
  extends RouteDependencies, EnterpriseReviewDependencies {
  readonly currentActor: CurrentActorPort
  readonly requestNow: () => Date
}
const root = '/api/organizations/:organizationId/enterprise/reviews'
const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
} as const
function id(params: RouteParams, key: string) {
  const value = enterpriseUuidSchema.safeParse(params[key])
  if (!value.success) throw new PlatformError('MALFORMED_REQUEST')
  return value.data
}
function query(request: Request) {
  const params = new URL(request.url).searchParams
  if ([...params.keys()].length !== new Set(params.keys()).size)
    throw new PlatformError('MALFORMED_REQUEST')
  return Object.fromEntries(params)
}
const listQuery = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  periodStart: z.string().optional(),
  periodEnd: z.string().optional(),
  timeZone: z.string().optional(),
  targetKind: z.string().optional(),
  status: z.string().optional(),
  search: z.string().default(''),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.literal('created_desc_id_asc').default('created_desc_id_asc'),
  cursor: z.string().max(4096).optional(),
})
export function createEnterpriseReviewRoutes(dependencies: EnterpriseReviewApiDependencies) {
  const list = new ListEnterpriseReviews(dependencies),
    reports = new ExportPortfolioReview(dependencies)
  const context = async (requestId: string): Promise<RequestContext> => ({
    actor: await dependencies.currentActor.current(),
    requestId,
    now: dependencies.requestNow(),
  })
  async function reportRequest(
    request: Request,
    params: RouteParams,
  ): Promise<EnterpriseReviewReportRequest> {
    const raw = query(request)
    if (raw.expectedFingerprint === undefined) throw new PlatformError('VALIDATION_FAILED')
    const parsed = enterpriseReviewReportQuerySchema.safeParse(raw),
      kind = enterpriseReviewReportKindSchema.safeParse(params.reportKind)
    if (!parsed.success || !kind.success) throw new PlatformError('MALFORMED_REQUEST')
    const p = parsed.data
    try {
      return {
        scope: { organizationId: id(params, 'organizationId'), dataMode: p.dataMode },
        kind: kind.data,
        runId: id(params, 'runId'),
        expectedFingerprint: p.expectedFingerprint,
        projection: p.projection,
        ...(p.returnPath ? { returnPath: p.returnPath } : {}),
        ...(p.returnFilter
          ? { returnFilter: enterpriseReviewFilterSchema.parse(JSON.parse(p.returnFilter)) }
          : {}),
        ...(p.returnPeriod
          ? { returnPeriod: enterpriseReviewPeriodSchema.parse(JSON.parse(p.returnPeriod)) }
          : {}),
      }
    } catch (e) {
      if (e instanceof PlatformError) throw e
      throw new PlatformError('MALFORMED_REQUEST')
    }
  }
  return {
    list: defineRoute(
      {
        method: 'GET',
        route: root,
        requires: ['database', 'auth'],
        handle: async (c) => {
          const p = listQuery.safeParse(query(c.request))
          if (!p.success) throw new PlatformError('MALFORMED_REQUEST')
          const v = p.data,
            filter = enterpriseReviewFilterSchema.safeParse({
              period:
                v.periodStart === undefined && v.periodEnd === undefined && v.timeZone === undefined
                  ? null
                  : { start: v.periodStart, end: v.periodEnd, timeZone: v.timeZone },
              targetKind: v.targetKind ?? null,
              status: v.status ?? null,
              search: v.search,
              limit: v.limit,
              sort: v.sort,
            })
          if (!filter.success) throw new PlatformError('MALFORMED_REQUEST')
          return {
            status: 200,
            body: await list.execute(await context(c.requestId), {
              scope: { organizationId: id(c.params, 'organizationId'), dataMode: v.dataMode },
              filter: filter.data,
              cursor: v.cursor,
            }),
            headers: privateHeaders,
          }
        },
      },
      dependencies,
    ),
    readReport: defineRoute(
      {
        method: 'GET',
        route: `${root}/:reportKind/:runId`,
        requires: ['database', 'auth'],
        handle: async (c) => ({
          status: 200,
          body: enterpriseReviewReportSchema.parse(
            await reports.read(
              await context(c.requestId),
              await reportRequest(c.request, c.params),
            ),
          ),
          headers: privateHeaders,
        }),
      },
      dependencies,
    ),
    exportCsv: defineRoute(
      {
        method: 'GET',
        route: `${root}/:reportKind/:runId/csv`,
        requires: ['database', 'auth'],
        handle: async (c) => {
          const input = await reportRequest(c.request, c.params),
            value = await reports.csv(await context(c.requestId), input)
          enterpriseReviewReportSchema.parse(value.report)
          return {
            status: 200,
            body: null,
            content: value.content,
            headers: {
              ...privateHeaders,
              'Content-Type': 'text/csv; charset=utf-8',
              'Content-Disposition': `attachment; filename="enterprise-review-${input.kind}-${input.runId}.csv"`,
              'X-Fixed-Fingerprint': value.report.fixed.fingerprint,
              'X-Projection-Hash': value.report.projectionHash,
              'X-Output-Policy': value.report.outputPolicy.version,
            },
          }
        },
      },
      dependencies,
    ),
    printableReport: defineRoute(
      {
        method: 'GET',
        route: `${root}/:reportKind/:runId/print`,
        requires: ['database', 'auth'],
        handle: async (c) => {
          const input = await reportRequest(c.request, c.params),
            value = await reports.print(await context(c.requestId), input)
          enterpriseReviewReportSchema.parse(value.report)
          return {
            status: 200,
            body: null,
            content: value.content,
            headers: {
              ...privateHeaders,
              'Content-Type': 'text/html; charset=utf-8',
              'Content-Security-Policy':
                "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
              'X-Fixed-Fingerprint': value.report.fixed.fingerprint,
              'X-Projection-Hash': value.report.projectionHash,
              'X-Output-Policy': value.report.outputPolicy.version,
            },
          }
        },
      },
      dependencies,
    ),
  }
}
