import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type { ObservationTransactionalPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import type { ReadDecisionLaborOptions } from '@/application/enterprise/use-cases/read-decision-labor-options'
import type { createSyntheticCompanyRolePhaseSource } from '@/infrastructure/enterprise/synthetic-company-role-phase-source'
import { enterpriseUuidSchema as uuid } from '@/infrastructure/persistence/enterprise-context-schema'
import { defineMutationRoute, type MutationRouteDependencies, type RouteParams } from '../route'
const body = z.strictObject({
  dataMode: z.enum(['demo', 'customer']),
  evaluationFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
})
const id = (params: RouteParams, key: string) => {
  const parsed = uuid.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data
}
export function createDecisionRolePhaseRoutes(
  d: MutationRouteDependencies<ObservationTransactionalPorts> & {
    options: ReadDecisionLaborOptions
    roleSource: Pick<
      ReturnType<typeof createSyntheticCompanyRolePhaseSource>,
      'prepare' | 'readInSnapshot'
    >
  },
) {
  const input = (params: RouteParams, b: z.infer<typeof body>) => ({
    scope: { organizationId: id(params, 'organizationId'), dataMode: b.dataMode },
    caseId: id(params, 'caseId'),
    evaluationRunId: id(params, 'evaluationRunId'),
    evaluationFingerprint: b.evaluationFingerprint,
  })
  return {
    prepare: defineMutationRoute(
      {
        method: 'POST',
        route:
          '/api/organizations/:organizationId/enterprise/decision-cases/:caseId/evaluations/:evaluationRunId/labor-role-bindings/from-profile',
        schema: body,
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          const selection = input(c.params, c.body),
            pins = await d.options.preparationInSnapshot(c, selection, c.transaction)
          for (const pin of pins)
            if (
              !(await d.roleSource.readInSnapshot(
                c,
                { ...selection.scope, ...pin },
                c.transaction,
                'process',
              ))
            )
              throw new PlatformError('VALIDATION_REQUIRED', 'ROLE_PHASE_SOURCE_UNAVAILABLE')
        },
        requires: ['database', 'auth'],
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          const selection = input(c.params, c.body),
            pins = await d.options.preparationInSnapshot(c, selection, c.transaction)
          const prepared = []
          let unavailable = 0
          for (const pin of pins) {
            const source = await d.roleSource.prepare(
              c,
              { ...selection.scope, ...pin },
              c.transaction,
            )
            if (source) prepared.push(source)
            else unavailable++
          }
          return {
            status: 201,
            body: { ...selection, prepared, unavailable, syntheticDependency: true },
          }
        },
      },
      d,
    ),
  }
}
