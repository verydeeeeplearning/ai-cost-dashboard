import 'server-only'
import { PlatformError } from '@/application/platform/platform-errors'
import { ExportPortfolioReview } from '@/application/enterprise/use-cases/export-portfolio-review'
import type {
  EnterpriseReviewPdfRenderer,
  EnterpriseReviewReportRequest,
} from '@/application/enterprise/ports/enterprise-review-reader'
import {
  enterpriseReviewFilterSchema,
  enterpriseReviewPeriodSchema,
  enterpriseReviewReportKindSchema,
  enterpriseReviewReportQuerySchema,
  enterpriseReviewReportSchema,
} from '@/infrastructure/persistence/enterprise-review-schema'
import { enterpriseUuidSchema } from '@/infrastructure/persistence/enterprise-context-schema'
import type { EnterpriseReviewApiDependencies } from './enterprise-reviews-api'
import { defineRoute, type RouteParams } from '../route'

export interface EnterpriseReviewPdfApiDependencies extends EnterpriseReviewApiDependencies {
  readonly pdfRenderer: EnterpriseReviewPdfRenderer
}
function uuid(params: RouteParams, key: string): string {
  const parsed = enterpriseUuidSchema.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data
}
/** PDF는 명시적으로 선택한 full 또는 restricted 정책만 사용한다. */
export function createEnterpriseReviewPdfRoutes(dependencies: EnterpriseReviewPdfApiDependencies) {
  const reports = new ExportPortfolioReview(dependencies)
  return {
    pdf: defineRoute(
      {
        method: 'GET',
        route: '/api/organizations/:organizationId/enterprise/reviews/:reportKind/:runId/pdf',
        requires: ['database', 'auth'],
        handle: async (c) => {
          const query = new URL(c.request.url).searchParams
          if ([...query.keys()].length !== new Set(query.keys()).size)
            throw new PlatformError('MALFORMED_REQUEST')
          if (query.get('expectedFingerprint') === null)
            throw new PlatformError('VALIDATION_FAILED')
          if (!['full', 'restricted'].includes(query.get('projection') ?? ''))
            throw new PlatformError('VALIDATION_FAILED')
          const parsed = enterpriseReviewReportQuerySchema.safeParse(Object.fromEntries(query)),
            kind = enterpriseReviewReportKindSchema.safeParse(c.params.reportKind)
          if (!parsed.success || !kind.success) throw new PlatformError('MALFORMED_REQUEST')
          const p = parsed.data
          let input: EnterpriseReviewReportRequest
          try {
            input = {
              scope: { organizationId: uuid(c.params, 'organizationId'), dataMode: p.dataMode },
              kind: kind.data,
              runId: uuid(c.params, 'runId'),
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
          const value = await reports.pdf(
            {
              actor: await dependencies.currentActor.current(),
              requestId: c.requestId,
              now: dependencies.requestNow(),
            },
            input,
          )
          enterpriseReviewReportSchema.parse(value.report)
          return {
            status: 200,
            body: null,
            content: value.bytes,
            headers: {
              'Cache-Control': 'private, no-store',
              'X-Content-Type-Options': 'nosniff',
              'Content-Type': 'application/pdf',
              'Content-Disposition': `attachment; filename="enterprise-review-${input.kind}-${input.runId}.pdf"`,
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
