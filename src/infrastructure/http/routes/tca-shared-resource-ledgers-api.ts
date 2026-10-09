import 'server-only'
import { z } from 'zod'
import {
  SharedResourceLedgerCommands,
  type SharedResourceLedgerDependencies,
  type SharedResourceLedgerSelection,
} from '@/application/tca/shared-resource-ledger-commands'
import type { EnterpriseTransactionalPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import { PlatformError } from '@/application/platform/platform-errors'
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

export interface SharedResourceLedgerApiDependencies
  extends
    SharedResourceLedgerDependencies,
    MutationRouteDependencies<EnterpriseTransactionalPorts> {}
export const sharedResourceLedgerBody = z.strictObject({
  dataMode: mode,
  allocationRevisionId: uuid,
  boundaryRevisionId: uuid,
})
const saveBody = sharedResourceLedgerBody.extend({
  previewFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
})
function id(params: RouteParams, key: string) {
  const parsed = uuid.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data.toLowerCase()
}
/** Next 등록과 composition은 통합 담당이 별도로 연결한다. */
export function createSharedResourceLedgerRoutes(d: SharedResourceLedgerApiDependencies) {
  const commands = new SharedResourceLedgerCommands(d),
    base = '/api/organizations/:organizationId/enterprise/shared-resource-ledgers',
    headers = { 'Cache-Control': 'private, no-store' }
  const selection = (
    params: RouteParams,
    body: z.infer<typeof sharedResourceLedgerBody>,
  ): SharedResourceLedgerSelection => ({
    scope: { organizationId: id(params, 'organizationId'), dataMode: body.dataMode },
    allocationRevisionId: body.allocationRevisionId.toLowerCase(),
    boundaryRevisionId: body.boundaryRevisionId.toLowerCase(),
  })
  return {
    sharedResourcePreview: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/preview',
        schema: sharedResourceLedgerBody,
        idempotencyExempt: true,
        authorizeReplay: async () => {},
        handle: async (c) => ({
          status: 200,
          body: investmentToJson(await commands.preview(c, selection(c.params, c.body))),
          headers,
        }),
      },
      d,
    ),
    sharedResourceCreate: defineMutationRoute(
      {
        method: 'POST',
        route: base,
        schema: saveBody,
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await commands.authorizeReplay(c, selection(c.params, c.body), c.transaction)
        },
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          return {
            status: 201,
            body: investmentToJson(
              await commands.save(
                c,
                { ...selection(c.params, c.body), previewFingerprint: c.body.previewFingerprint },
                c.transaction,
              ),
            ),
            headers,
          }
        },
      },
      d,
    ),
    sharedResourceRead: defineRoute(
      {
        method: 'GET',
        route: base + '/:ledgerRevisionId',
        requires: ['database', 'auth'],
        handle: async (c) => {
          const params = new URL(c.request.url).searchParams
          if ([...params.keys()].length !== new Set(params.keys()).size)
            throw new PlatformError('MALFORMED_REQUEST')
          const query = z.strictObject({ dataMode: mode }).safeParse(Object.fromEntries(params))
          if (!query.success) throw new PlatformError('MALFORMED_REQUEST')
          return {
            status: 200,
            body: investmentToJson(
              await commands.read(
                {
                  actor: await d.currentActor.current(),
                  requestId: c.requestId,
                  now: d.requestNow?.() ?? new Date(),
                },
                { organizationId: id(c.params, 'organizationId'), dataMode: query.data.dataMode },
                id(c.params, 'ledgerRevisionId'),
              ),
            ),
            headers,
          }
        },
      },
      d,
    ),
  }
}
