import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type { ObservationTransactionalPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import type { createPublicMacroServices } from '@/infrastructure/enterprise/public-macro-services'
import { enterpriseUuidSchema as uuid } from '@/infrastructure/persistence/enterprise-context-schema'
import {
  defineRoute,
  defineMutationRoute,
  type MutationRouteDependencies,
  type RouteParams,
} from '../route'

const query = z.strictObject({
  dataMode: z.enum(['demo', 'customer']),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  evaluationRunId: uuid,
  alternativeRevisionId: uuid,
  policyId: uuid.optional(),
})
const id = (params: RouteParams, key: string) => {
  const parsed = uuid.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data
}
export function createPublicMacroRoutes(
  d: MutationRouteDependencies<ObservationTransactionalPorts> & {
    services: ReturnType<typeof createPublicMacroServices>
    requestNow?: () => Date
  },
) {
  return {
    prepareCompany: defineMutationRoute(
      {
        method: 'POST',
        route:
          '/api/organizations/:organizationId/enterprise/decision-cases/:caseId/evaluations/:evaluationRunId/macro-investment/from-company-profile',
        schema: z.strictObject({
          dataMode: z.enum(['demo', 'customer']),
          evaluationFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
          alternativeRevisionId: uuid,
        }),
        requires: ['database', 'auth'],
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await c.transaction.currentAccess.requireReadAccess({
            actor: c.actor,
            organizationId: id(c.params, 'organizationId'),
            action: 'enterprise.write',
            references: [
              {
                kind: 'organization',
                organizationId: id(c.params, 'organizationId'),
                dataKind: 'organization_reference',
              },
            ],
          })
          const preview = await d.services.reader.readInSnapshot(
            c,
            {
              organizationId: id(c.params, 'organizationId'),
              dataMode: c.body.dataMode,
              caseId: id(c.params, 'caseId'),
              evaluationRunId: id(c.params, 'evaluationRunId'),
              evaluationFingerprint: c.body.evaluationFingerprint,
              alternativeRevisionId: c.body.alternativeRevisionId,
            },
            c.transaction,
          )
          if (preview.candidates.length === 0) throw new PlatformError('NOT_FOUND')
        },
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          return {
            status: 201,
            body: await d.services.company.execute(
              c,
              {
                organizationId: id(c.params, 'organizationId'),
                dataMode: c.body.dataMode,
                caseId: id(c.params, 'caseId'),
                evaluationRunId: id(c.params, 'evaluationRunId'),
                evaluationFingerprint: c.body.evaluationFingerprint,
                alternativeRevisionId: c.body.alternativeRevisionId,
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
          '/api/organizations/:organizationId/enterprise/views/decision-cases/:caseId/macro-investment',
        requires: ['database', 'auth'],
        handle: async (c) => {
          const params = new URL(c.request.url).searchParams
          if ([...params.keys()].some((key) => params.getAll(key).length !== 1))
            throw new PlatformError('MALFORMED_REQUEST')
          const parsed = query.safeParse(Object.fromEntries(params))
          if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
          const { fingerprint, ...value } = parsed.data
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
                ...value,
                organizationId: id(c.params, 'organizationId'),
                caseId: id(c.params, 'caseId'),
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
        route: '/api/organizations/:organizationId/enterprise/public-macro-reference/from-capture',
        schema: z.strictObject({ dataMode: z.enum(['demo', 'customer']) }),
        requires: ['database', 'auth'],
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await c.transaction.evidenceAccess.requireEvidenceWrite(c.actor, { scope: 'public' })
          if (!(await d.services.source.readInSnapshot(c, c.transaction, 'process')))
            throw new PlatformError('NOT_FOUND')
        },
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          const evidence = await d.services.source.captureInSnapshot(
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
