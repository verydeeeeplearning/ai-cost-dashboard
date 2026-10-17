import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type { ObservationTransactionalPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import { enterpriseUuidSchema } from '@/infrastructure/persistence/enterprise-context-schema'
import type { createPublicGpuServices } from '@/infrastructure/enterprise/public-gpu-services'
import { defineRoute, defineMutationRoute, type MutationRouteDependencies } from '../route'

const query = z.strictObject({
  dataMode: z.enum(['demo', 'customer']),
  evaluationRunId: enterpriseUuidSchema,
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  alternativeRevisionId: enterpriseUuidSchema,
})
export function createPublicGpuRoutes(
  d: MutationRouteDependencies<ObservationTransactionalPorts> & {
    services: ReturnType<typeof createPublicGpuServices>
    requestNow?: () => Date
  },
) {
  const id = (v: unknown) => {
    const p = enterpriseUuidSchema.safeParse(v)
    if (!p.success) throw new PlatformError('MALFORMED_REQUEST')
    return p.data
  }
  return {
    fromProfile: defineMutationRoute(
      {
        method: 'POST',
        route:
          '/api/organizations/:organizationId/enterprise/decision-cases/:caseId/evaluations/:evaluationRunId/public-gpu/from-profile',
        schema: z.strictObject({
          dataMode: z.enum(['demo', 'customer']),
          evaluationFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
          alternativeRevisionId: enterpriseUuidSchema,
          profileCandidateId: z.string().min(1).max(200),
        }),
        requires: ['database', 'auth'],
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await d.services.costs.authorizeReplay(
            { actor: c.actor, requestId: c.requestId, now: d.requestNow?.() ?? new Date() },
            {
              ...c.body,
              organizationId: id(c.params.organizationId),
              caseId: id(c.params.caseId),
              evaluationRunId: id(c.params.evaluationRunId),
            },
            c.transaction,
          )
        },
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          return {
            status: 201,
            body: await d.services.costs.execute(
              { actor: c.actor, requestId: c.requestId, now: d.requestNow?.() ?? new Date() },
              {
                ...c.body,
                organizationId: id(c.params.organizationId),
                caseId: id(c.params.caseId),
                evaluationRunId: id(c.params.evaluationRunId),
              },
              c.transaction,
            ),
          }
        },
      },
      d,
    ),
    preview: defineRoute(
      {
        method: 'GET',
        route:
          '/api/organizations/:organizationId/enterprise/views/decision-cases/:caseId/public-gpu',
        requires: ['database', 'auth'],
        handle: async (c) => {
          const params = new URL(c.request.url).searchParams
          if ([...params.keys()].some((key) => params.getAll(key).length !== 1))
            throw new PlatformError('MALFORMED_REQUEST')
          const p = query.safeParse(Object.fromEntries(params))
          if (!p.success) throw new PlatformError('MALFORMED_REQUEST')
          const { fingerprint, ...values } = p.data
          return {
            status: 200,
            headers: { 'Cache-Control': 'private, no-store' },
            body: await d.services.reader.preview(
              {
                actor: await d.currentActor.current(),
                requestId: c.requestId,
                now: d.requestNow?.() ?? new Date(),
              },
              {
                ...values,
                organizationId: id(c.params.organizationId),
                caseId: id(c.params.caseId),
                evaluationFingerprint: fingerprint,
              },
            ),
          }
        },
      },
      d,
    ),
    capturePublic: defineMutationRoute(
      {
        method: 'POST',
        route: '/api/organizations/:organizationId/enterprise/public-gpu-reference/from-capture',
        schema: z.strictObject({ dataMode: z.enum(['demo', 'customer']) }),
        requires: ['database', 'auth'],
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await c.transaction.evidenceAccess.requireEvidenceWrite(c.actor, { scope: 'public' })
          if (
            !(await d.services.source.readInSnapshot(
              { actor: c.actor, requestId: c.requestId, now: d.requestNow?.() ?? new Date() },
              c.transaction,
              'process',
            ))
          )
            throw new PlatformError('NOT_FOUND')
        },
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          const e = await d.services.source.captureInSnapshot(
            { actor: c.actor, requestId: c.requestId, now: d.requestNow?.() ?? new Date() },
            { organizationId: id(c.params.organizationId), dataMode: c.body.dataMode },
            c.transaction,
          )
          return {
            status: 201,
            body: {
              evidenceId: e.id,
              evidenceHash: e.payloadHash,
              sourceRevisionId: e.sourceRevisionId,
              syntheticDependency: false,
            },
          }
        },
      },
      d,
    ),
  }
}
