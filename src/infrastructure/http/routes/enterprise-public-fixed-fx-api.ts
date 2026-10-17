import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type { ObservationTransactionalPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import type { createPublicFixedFxServices } from '@/infrastructure/db/public-fixed-fx-services'
import { enterpriseUuidSchema } from '@/infrastructure/persistence/enterprise-context-schema'
import { FIXED_PUBLIC_ECB_REVISIONS } from '@/infrastructure/ingestion/fx/fixed-public-ecb-connector'
import { defineMutationRoute, type MutationRouteDependencies } from '../route'

export function createPublicFixedFxRoutes(
  d: MutationRouteDependencies<ObservationTransactionalPorts> & {
    services: Awaited<ReturnType<typeof createPublicFixedFxServices>>
  },
) {
  return {
    prepare: defineMutationRoute(
      {
        method: 'POST',
        route:
          '/api/organizations/:organizationId/enterprise/public-fx-reference/from-fixed-capture',
        schema: z.strictObject({
          dataMode: z.enum(['demo', 'customer']),
          referenceRevisionId: z.enum(FIXED_PUBLIC_ECB_REVISIONS).optional(),
        }),
        requires: ['database', 'auth'],
        idempotencyExempt: true,
        authorizeReplay: async () => undefined,
        handle: async (c) => {
          const org = enterpriseUuidSchema.safeParse(c.params.organizationId)
          if (!org.success) throw new PlatformError('MALFORMED_REQUEST')
          if (!c.idempotencyKey || !/^[A-Za-z0-9_-]{8,200}$/.test(c.idempotencyKey))
            throw new PlatformError('IDEMPOTENCY_KEY_REQUIRED')
          const result = await d.services.prepare(
            { actor: c.actor, requestId: c.requestId, now: c.now },
            { organizationId: org.data, dataMode: c.body.dataMode },
            c.idempotencyKey,
            c.body.referenceRevisionId,
          )
          return { status: result.duplicate ? 200 : 201, body: result }
        },
      },
      d,
    ),
  }
}
