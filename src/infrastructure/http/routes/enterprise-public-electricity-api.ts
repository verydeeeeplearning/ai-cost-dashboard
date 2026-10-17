import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type { ObservationTransactionalPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import type { createPublicElectricityServices } from '@/infrastructure/enterprise/public-electricity-services'
import { enterpriseUuidSchema as uuid } from '@/infrastructure/persistence/enterprise-context-schema'
import {
  defineMutationRoute,
  defineRoute,
  type MutationRouteDependencies,
  type RouteParams,
} from '../route'

const body = z.strictObject({
  dataMode: z.enum(['demo', 'customer']),
  evaluationFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  alternativeRevisionId: uuid,
})
const query = z.strictObject({
  dataMode: z.enum(['demo', 'customer']),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  evaluationRunId: uuid,
  alternativeRevisionId: uuid,
})
const id = (params: RouteParams, key: string) => {
  const parsed = uuid.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data
}
export function createPublicElectricityRoutes(
  d: MutationRouteDependencies<ObservationTransactionalPorts> & {
    services: ReturnType<typeof createPublicElectricityServices>
    requestNow?: () => Date
  },
) {
  const selection = (params: RouteParams, b: z.infer<typeof body>) => ({
    organizationId: id(params, 'organizationId'),
    dataMode: b.dataMode,
    caseId: id(params, 'caseId'),
    evaluationRunId: id(params, 'evaluationRunId'),
    evaluationFingerprint: b.evaluationFingerprint,
    alternativeRevisionId: b.alternativeRevisionId,
  })
  return {
    preview: defineRoute(
      {
        method: 'GET',
        route:
          '/api/organizations/:organizationId/enterprise/views/decision-cases/:caseId/public-electricity',
        requires: ['database', 'auth'],
        handle: async (c) => {
          const params = new URL(c.request.url).searchParams
          if ([...params.keys()].some((key) => params.getAll(key).length !== 1))
            throw new PlatformError('MALFORMED_REQUEST')
          const parsed = query.safeParse(Object.fromEntries(params))
          if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
          const value = parsed.data
          return {
            status: 200,
            headers: { 'Cache-Control': 'private, no-store' },
            body: await d.services.costs.preview(
              {
                actor: await d.currentActor.current(),
                requestId: c.requestId,
                now: d.requestNow?.() ?? new Date(),
              },
              {
                organizationId: id(c.params, 'organizationId'),
                dataMode: value.dataMode,
                caseId: id(c.params, 'caseId'),
                evaluationRunId: value.evaluationRunId,
                evaluationFingerprint: value.fingerprint,
                alternativeRevisionId: value.alternativeRevisionId,
              },
            ),
          }
        },
      },
      d,
    ),
    fromProfile: defineMutationRoute(
      {
        method: 'POST',
        route:
          '/api/organizations/:organizationId/enterprise/decision-cases/:caseId/evaluations/:evaluationRunId/public-electricity/from-profile',
        schema: body,
        requires: ['database', 'auth'],
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await d.services.costs.authorizeReplay(c, selection(c.params, c.body), c.transaction)
        },
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          return {
            status: 201,
            body: await d.services.costs.execute(c, selection(c.params, c.body), c.transaction),
          }
        },
      },
      d,
    ),
    capturePublic: defineMutationRoute(
      {
        method: 'POST',
        route:
          '/api/organizations/:organizationId/enterprise/public-electricity-reference/from-capture',
        schema: z.strictObject({ dataMode: z.enum(['demo', 'customer']) }),
        requires: ['database', 'auth'],
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await c.transaction.evidenceAccess.requireEvidenceWrite(c.actor, { scope: 'public' })
          await d.services.source.requirePublicTariffInSnapshot(c, c.transaction, 'process')
        },
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          const evidence = await d.services.source.preparePublicTariffInSnapshot(
            c,
            { organizationId: id(c.params, 'organizationId'), dataMode: c.body.dataMode },
            c.transaction,
          )
          return {
            status: 201,
            body: {
              evidenceId: evidence.id,
              evidenceHash: evidence.payloadHash,
              sourceRevisionId: evidence.sourceRevisionId,
              syntheticDependency: false,
            },
          }
        },
      },
      d,
    ),
  }
}
