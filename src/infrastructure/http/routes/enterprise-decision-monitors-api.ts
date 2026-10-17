import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import { RegisterSyntheticDecisionMonitors } from '@/application/enterprise/use-cases/register-synthetic-decision-monitors'
import type { SyntheticDecisionMonitorFeed } from '@/application/enterprise/ports/decision-monitor-registration'
import type { ObservationDependencies } from '@/application/enterprise/use-cases/observations'
import type { ObservationTransactionalPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import { enterpriseUuidSchema } from '@/infrastructure/persistence/enterprise-context-schema'
import { defineMutationRoute, type MutationRouteDependencies } from '../route'
export function createDecisionMonitorRegistrationRoute(
  d: ObservationDependencies &
    MutationRouteDependencies<ObservationTransactionalPorts> & {
      monitorFeed: SyntheticDecisionMonitorFeed
    },
) {
  const registration = (tx: ObservationTransactionalPorts | null | undefined) => {
    if (!tx?.decisionMonitors) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    return tx.decisionMonitors
  }
  const service = new RegisterSyntheticDecisionMonitors({
    capabilities: d.capabilities,
    feed: d.monitorFeed,
    unitOfWork: {
      writeSnapshot: (work) => d.unitOfWork.writeSnapshot((tx) => work(registration(tx))),
    },
  })
  const input = (organizationId: unknown, body: { dataMode: 'demo'; feedId: string }) => {
    const parsed = enterpriseUuidSchema.safeParse(organizationId)
    if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
    return {
      scope: { organizationId: parsed.data.toLowerCase(), dataMode: body.dataMode },
      feedId: body.feedId,
    }
  }
  return defineMutationRoute(
    {
      method: 'POST',
      route: '/api/organizations/:organizationId/enterprise/decision-monitors/register',
      schema: z.strictObject({
        dataMode: z.literal('demo'),
        feedId: z.string().regex(/^[a-z0-9][a-z0-9._/-]{0,127}$/),
      }),
      authorizeReplay: (c) =>
        service.authorizeReplay(
          c,
          input(c.params.organizationId, c.body),
          registration(c.transaction),
        ),
      handle: async (c) => ({
        status: 200,
        headers: { 'Cache-Control': 'private, no-store' },
        body: await service.register(
          c,
          input(c.params.organizationId, c.body),
          registration(c.transaction),
        ),
      }),
    },
    d,
  )
}
