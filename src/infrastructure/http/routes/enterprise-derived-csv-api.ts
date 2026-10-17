import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import { ReadCommercialCsv } from '@/application/enterprise/use-cases/read-commercial-csv'
import {
  ReadFollowupCsv,
  type FollowupCsvDependencies,
} from '@/application/enterprise/use-cases/read-followup-csv'
import { enterpriseUuidSchema as uuid } from '@/infrastructure/persistence/enterprise-context-schema'
import { defineRoute } from '../route'
import type { DecisionCommercialApiDependencies } from './enterprise-decision-commercial-api'

export type EnterpriseDerivedCsvApiDependencies = DecisionCommercialApiDependencies &
  FollowupCsvDependencies
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const commercialQuery = z.strictObject({
  dataMode: z.enum(['demo', 'customer']),
  recognitionPolicy: z.enum(['service_period', 'cash_received']).default('service_period'),
  expectedPlanHash: hash,
  revenueRevisionId: uuid.optional(),
  expectedRevenueHash: hash.optional(),
})
const followupQuery = z.strictObject({
  dataMode: z.enum(['demo', 'customer']),
  decisionRecordId: uuid,
  expectedComparisonHash: hash,
})
export function createEnterpriseDerivedCsvRoutes(deps: EnterpriseDerivedCsvApiDependencies) {
  const commercial = new ReadCommercialCsv(deps),
    followup = new ReadFollowupCsv(deps)
  const make = (kind: 'commercial' | 'followup') =>
    defineRoute(
      {
        method: 'GET',
        route:
          kind === 'commercial'
            ? '/api/organizations/:organizationId/enterprise/views/commercial-plans/:planRevisionId/csv'
            : '/api/organizations/:organizationId/enterprise/views/decision-cases/:caseId/followup-comparisons/:comparisonId/csv',
        requires: ['database', 'auth'],
        handle: async (c) => {
          const search = new URL(c.request.url).searchParams
          if ([...search.keys()].some((key) => search.getAll(key).length !== 1))
            throw new PlatformError('MALFORMED_REQUEST')
          const organizationId = uuid.safeParse(c.params.organizationId)
          if (!organizationId.success) throw new PlatformError('MALFORMED_REQUEST')
          const context = {
            actor: await deps.currentActor.current(),
            now: deps.requestNow?.() ?? new Date(),
            requestId: c.requestId,
          }
          let output
          if (kind === 'commercial') {
            const parsed = commercialQuery.safeParse(Object.fromEntries(search)),
              plan = uuid.safeParse(c.params.planRevisionId)
            if (!parsed.success || !plan.success) throw new PlatformError('MALFORMED_REQUEST')
            const { dataMode, ...fields } = parsed.data
            output = await commercial.execute(context, {
              ...fields,
              planRevisionId: plan.data,
              scope: { organizationId: organizationId.data, dataMode },
            })
          } else {
            const parsed = followupQuery.safeParse(Object.fromEntries(search)),
              caseId = uuid.safeParse(c.params.caseId),
              comparisonId = uuid.safeParse(c.params.comparisonId)
            if (!parsed.success || !caseId.success || !comparisonId.success)
              throw new PlatformError('MALFORMED_REQUEST')
            const { dataMode, ...fields } = parsed.data
            output = await followup.execute(context, {
              ...fields,
              caseId: caseId.data,
              comparisonId: comparisonId.data,
              scope: { organizationId: organizationId.data, dataMode },
            })
          }
          return {
            status: 200,
            body: null,
            content: output.content,
            headers: {
              'Cache-Control': 'private, no-store',
              'Content-Type': 'text/csv; charset=utf-8',
              'Content-Disposition': `attachment; filename="${output.fileName}"`,
              'X-Content-Hash': output.contentHash,
              'X-Fixed-Fingerprint': output.fingerprint,
              'X-Output-Policy': 'enterprise-review-output/1-full',
            },
          }
        },
      },
      deps,
    )
  return { commercial: make('commercial'), followup: make('followup') }
}
