import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type { PrepareSyntheticCloudGpuAlternative } from '@/application/enterprise/use-cases/prepare-synthetic-cloud-gpu-alternative'
import type { ObservationTransactionalPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import { enterpriseUuidSchema } from '@/infrastructure/persistence/enterprise-context-schema'
import { defineMutationRoute, type MutationRouteDependencies } from '../route'

export function createPublicGpuCloudPrepareRoutes(
  d: MutationRouteDependencies<ObservationTransactionalPorts> & {
    company: PrepareSyntheticCloudGpuAlternative
  },
) {
  const id = (value: unknown) => {
    const parsed = enterpriseUuidSchema.safeParse(value)
    if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
    return parsed.data
  }
  return {
    prepareCloudAlternative: defineMutationRoute(
      {
        method: 'POST',
        route:
          '/api/organizations/:organizationId/enterprise/decision-cases/:caseId/evaluations/:evaluationRunId/public-gpu/prepare-cloud-alternative',
        schema: z.strictObject({
          dataMode: z.enum(['demo', 'customer']),
          evaluationFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
        }),
        requires: ['database', 'auth'],
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await d.company.authorizeReplay(
            { actor: c.actor, requestId: c.requestId, now: c.now },
            {
              organizationId: id(c.params.organizationId),
              dataMode: c.body.dataMode,
              caseId: id(c.params.caseId),
              evaluationRunId: id(c.params.evaluationRunId),
              evaluationFingerprint: c.body.evaluationFingerprint,
            },
            c.transaction,
          )
        },
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          return {
            status: 201,
            body: await d.company.execute(
              { actor: c.actor, requestId: c.requestId, now: c.now },
              {
                organizationId: id(c.params.organizationId),
                dataMode: c.body.dataMode,
                caseId: id(c.params.caseId),
                evaluationRunId: id(c.params.evaluationRunId),
                evaluationFingerprint: c.body.evaluationFingerprint,
              },
              c.transaction,
            ),
          }
        },
      },
      d,
    ),
  }
}
