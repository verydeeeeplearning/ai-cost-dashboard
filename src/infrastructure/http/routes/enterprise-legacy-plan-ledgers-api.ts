import 'server-only'
import { z } from 'zod'
import {
  LegacyPlanLedgerCommands,
  type LegacyPlanLedgerDependencies,
  type LegacyPlanLedgerSelection,
} from '@/application/tca/legacy-plan-ledger-commands'
import type { EnterpriseTransactionalPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import { legacyPlanProjectionSchema } from '@/infrastructure/persistence/legacy-plan-projection-schema'
import {
  enterpriseUuidSchema as uuid,
  enterpriseDataModeSchema as mode,
} from '@/infrastructure/persistence/enterprise-context-schema'
import {
  defineMutationRoute,
  defineRoute,
  type MutationRouteDependencies,
  type RouteParams,
} from '../route'
export interface LegacyPlanLedgerApiDependencies
  extends LegacyPlanLedgerDependencies, MutationRouteDependencies<EnterpriseTransactionalPorts> {}
export const legacyPlanLedgerBody = z.strictObject({
  dataMode: mode,
  sourceRunId: uuid,
  selection: z.enum(['selected', 'baseline']),
  boundaryRevisionId: uuid,
  periods: legacyPlanProjectionSchema.shape.periods,
  periodIds: z.array(z.string().min(1).max(2000)).min(1).max(1000),
  serviceBindingRevisionIds: z.array(uuid).min(1).max(1000).optional(),
})
const saveBody = legacyPlanLedgerBody.extend({
  previewFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
})
function id(p: RouteParams, key: string) {
  const v = uuid.safeParse(p[key])
  if (!v.success) throw new PlatformError('MALFORMED_REQUEST')
  return v.data.toLowerCase()
}
export function createLegacyPlanLedgerRoutes(d: LegacyPlanLedgerApiDependencies) {
  const commands = new LegacyPlanLedgerCommands(d),
    base = '/api/organizations/:organizationId/enterprise',
    headers = { 'Cache-Control': 'private, no-store' }
  const selection = (
    p: RouteParams,
    v: z.infer<typeof legacyPlanLedgerBody>,
  ): LegacyPlanLedgerSelection => ({
    scope: { organizationId: id(p, 'organizationId'), dataMode: v.dataMode },
    sourceRunId: v.sourceRunId.toLowerCase(),
    selection: v.selection,
    boundaryRevisionId: v.boundaryRevisionId.toLowerCase(),
    periods: v.periods,
    periodIds: v.periodIds,
    ...(v.serviceBindingRevisionIds
      ? { serviceBindingRevisionIds: v.serviceBindingRevisionIds.map((id) => id.toLowerCase()) }
      : {}),
  })
  return {
    legacyPlanPreview: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/legacy-plan-ledgers/preview',
        schema: legacyPlanLedgerBody,
        idempotencyExempt: true,
        authorizeReplay: async () => {},
        handle: async (c) => ({
          status: 200,
          body: await commands.preview(c, selection(c.params, c.body)),
          headers,
        }),
      },
      d,
    ),
    legacyPlanCreate: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/legacy-plan-ledgers',
        schema: saveBody,
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await commands.authorizeReplay(c, selection(c.params, c.body), c.transaction)
        },
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          return {
            status: 201,
            body: await commands.save(
              c,
              { ...selection(c.params, c.body), previewFingerprint: c.body.previewFingerprint },
              c.transaction,
            ),
            headers,
          }
        },
      },
      d,
    ),
    legacyPlanRead: defineRoute(
      {
        method: 'GET',
        route: base + '/legacy-plan-projections/:projectionId',
        requires: ['database', 'auth'],
        handle: async (c) => {
          const params = new URL(c.request.url).searchParams
          if (new Set(params.keys()).size !== [...params.keys()].length)
            throw new PlatformError('MALFORMED_REQUEST')
          const q = z.strictObject({ dataMode: mode }).safeParse(Object.fromEntries(params))
          if (!q.success) throw new PlatformError('MALFORMED_REQUEST')
          return {
            status: 200,
            body: await commands.read(
              {
                actor: await d.currentActor.current(),
                requestId: c.requestId,
                now: d.requestNow?.() ?? new Date(),
              },
              { organizationId: id(c.params, 'organizationId'), dataMode: q.data.dataMode },
              id(c.params, 'projectionId'),
            ),
            headers,
          }
        },
      },
      d,
    ),
  }
}
