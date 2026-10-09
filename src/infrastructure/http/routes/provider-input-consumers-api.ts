import 'server-only'
import { z } from 'zod'
import {
  ProviderInputConsumers,
  type ProviderCostSelection,
} from '@/application/providers/provider-input-consumers'
import type { ObservationDependencies } from '@/application/enterprise/use-cases/observations'
import type { ObservationTransactionalPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  enterpriseDataModeSchema as mode,
  enterpriseUuidSchema as uuid,
} from '@/infrastructure/persistence/enterprise-context-schema'
import { defineMutationRoute, type MutationRouteDependencies, type RouteParams } from '../route'
export interface ProviderInputConsumerApiDependencies
  extends ObservationDependencies, MutationRouteDependencies<ObservationTransactionalPorts> {}
export const providerInputRefSchema = z.strictObject({
  inputId: uuid,
  inputHash: z.string().regex(/^[a-f0-9]{64}$/),
  priceBasis: z.enum(['public_reference', 'reviewed_quote', 'hypothesis']),
})
export const providerCostConsumerBody = z.strictObject({
  dataMode: mode,
  providerInput: providerInputRefSchema,
  boundaryRevisionId: uuid,
  sourceLineKey: z.string().min(1).max(200),
  categoryId: z.enum(['compute', 'model_api']),
  cashDate: z.string().datetime({ offset: true }).nullable(),
})
const saveBody = providerCostConsumerBody.extend({
  previewFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
})
const commercialBody = z.strictObject({
  dataMode: mode,
  providerInput: providerInputRefSchema,
  expectedRevisionId: uuid,
  expectedGeneration: z.number().int().positive(),
})
function id(params: RouteParams, key: string) {
  const parsed = uuid.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data.toLowerCase()
}
export function createProviderInputConsumerRoutes(d: ProviderInputConsumerApiDependencies) {
  const commands = new ProviderInputConsumers(d),
    base = '/api/organizations/:organizationId/enterprise/provider-input-consumers',
    headers = { 'Cache-Control': 'private, no-store' }
  const selection = (
    params: RouteParams,
    v: z.infer<typeof providerCostConsumerBody>,
  ): ProviderCostSelection => ({
    scope: { organizationId: id(params, 'organizationId'), dataMode: v.dataMode },
    providerInput: { ...v.providerInput, inputId: v.providerInput.inputId.toLowerCase() },
    boundaryRevisionId: v.boundaryRevisionId.toLowerCase(),
    sourceLineKey: v.sourceLineKey,
    categoryId: v.categoryId,
    cashDate: v.cashDate,
  })
  return {
    preview: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/preview',
        schema: providerCostConsumerBody,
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
    ledger: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/ledgers',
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
    commercial: defineMutationRoute(
      {
        method: 'POST',
        route: base + '/commercial-plans/:entityId/revisions',
        schema: commercialBody,
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await commands.authorizeCommercial(
            c,
            { organizationId: id(c.params, 'organizationId'), dataMode: c.body.dataMode },
            c.body.providerInput,
            c.transaction,
          )
        },
        handle: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          return {
            status: 201,
            body: await commands.adoptCommercial(
              c,
              {
                scope: {
                  organizationId: id(c.params, 'organizationId'),
                  dataMode: c.body.dataMode,
                },
                providerInput: c.body.providerInput,
                entityId: id(c.params, 'entityId'),
                expectedRevisionId: c.body.expectedRevisionId,
                expectedGeneration: c.body.expectedGeneration,
              },
              c.transaction,
            ),
            headers,
          }
        },
      },
      d,
    ),
  }
}
