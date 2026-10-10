import 'server-only'
import { z } from 'zod'
import { assertEnterpriseWriterEnabled } from '@/application/enterprise/capabilities'
import { ConsumeDecisionAnalysisJobs } from '@/application/enterprise/use-cases/consume-decision-analysis-jobs'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseDecisionApiDependencies } from './enterprise-decisions-api'
import type { DecisionAnalysisJobs } from '@/application/enterprise/use-cases/run-decision-analysis-job'
import { defineMutationRoute } from '../route'

export function createDecisionAnalysisConsumerRoute(
  deps: EnterpriseDecisionApiDependencies & { readonly jobs: Pick<DecisionAnalysisJobs, 'run'> },
) {
  const consumer = new ConsumeDecisionAnalysisJobs({
    ...deps,
    clock: { now: () => (deps.requestNow?.() ?? new Date()).toISOString() },
  })
  return defineMutationRoute(
    {
      method: 'POST',
      route: '/api/organizations/:organizationId/enterprise/analysis-jobs/tick',
      schema: z.strictObject({
        dataMode: z.literal('demo'),
        limit: z.number().int().min(1).max(20).default(4),
        cursor: z
          .uuid()
          .transform((value) => value.toLowerCase())
          .nullable()
          .default(null),
      }),
      maxBodyBytes: 1000,
      idempotencyExempt: true,
      authorizeReplay: async () => {},
      handle: async (context) => {
        assertEnterpriseWriterEnabled(deps.capabilities, 'decision_evaluations')
        const parsed = z.uuid().safeParse(context.params.organizationId)
        if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
        const result = await consumer.tick(
          context,
          { organizationId: parsed.data.toLowerCase(), dataMode: 'demo' },
          context.body.limit,
          context.body.cursor,
        )
        return { status: 200, body: result, headers: { 'Cache-Control': 'private, no-store' } }
      },
    },
    deps,
  )
}
