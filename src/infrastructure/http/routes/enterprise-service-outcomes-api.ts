import 'server-only'
import { z } from 'zod'
import {
  ServiceOutcomes,
  type ServiceOutcomeEdit,
} from '@/application/enterprise/use-cases/service-outcomes'
import type { EnterpriseServiceApiDependencies } from './enterprise-services-api'
import {
  enterpriseDataModeSchema as mode,
  enterpriseUuidSchema as uuid,
} from '@/infrastructure/persistence/enterprise-context-schema'
import {
  outcomeDefinitionRevisionSchema,
  workloadRequirementRevisionSchema,
  workloadSupplyChainRequirementSchema,
} from '@/infrastructure/persistence/enterprise-measurement-schema'
import { PlatformError } from '@/application/platform/platform-errors'
import { defineMutationRoute, defineRoute, type RouteParams } from '../route'
const metadata = {
  organizationId: true,
  dataMode: true,
  id: true,
  entityId: true,
  revisionNo: true,
  parentRevisionId: true,
  schemaVersion: true,
  payloadHash: true,
  createdAt: true,
  createdBy: true,
  serviceId: true,
} as const
export const outcomeDefinitionFieldsSchema = z
  .strictObject(outcomeDefinitionRevisionSchema.shape)
  .omit(metadata)
export const requirementFieldsSchema = workloadRequirementRevisionSchema
  .omit(metadata)
  .omit({ supplyChain: true })
const legacyBody = z.discriminatedUnion('kind', [
  z.strictObject({
    dataMode: mode,
    kind: z.literal('outcome_definition'),
    fields: outcomeDefinitionFieldsSchema,
    parentRevisionId: uuid.nullable(),
  }),
  z.strictObject({
    dataMode: mode,
    kind: z.literal('requirement'),
    fields: requirementFieldsSchema,
    parentRevisionId: uuid.nullable(),
  }),
])
export const serviceOutcomeSaveBodySchema = z.union([
  legacyBody,
  z.strictObject({
    dataMode: mode,
    kind: z.literal('requirement'),
    contractVersion: z.literal('token-supply-chain/1'),
    fields: requirementFieldsSchema.extend({ supplyChain: workloadSupplyChainRequirementSchema }),
    parentRevisionId: uuid.nullable(),
  }),
])
const body = serviceOutcomeSaveBodySchema
const readQuery = z.strictObject({
  dataMode: mode,
  kind: z.enum(['outcome_definition', 'requirement']),
})
function id(params: RouteParams, key: string) {
  const value = uuid.safeParse(params[key])
  if (!value.success) throw new PlatformError('MALFORMED_REQUEST')
  return value.data.toLowerCase()
}
export function createEnterpriseServiceOutcomeRoutes(d: EnterpriseServiceApiDependencies) {
  const serviceOutcomes = new ServiceOutcomes(d),
    base = '/api/organizations/:organizationId/enterprise/services/:serviceId/outcomes'
  const input = (params: RouteParams, data: z.infer<typeof body>): ServiceOutcomeEdit => ({
    ...data,
    serviceId: id(params, 'serviceId'),
    scope: { organizationId: id(params, 'organizationId'), dataMode: data.dataMode },
  })
  return {
    serviceOutcomeSave: defineMutationRoute(
      {
        method: 'POST',
        route: base,
        schema: body,
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await serviceOutcomes.authorizeReplay(c, input(c.params, c.body), c.transaction)
        },
        handle: async (c) => ({
          status: 201,
          body: await serviceOutcomes.save(c, input(c.params, c.body), c.transaction),
        }),
      },
      d,
    ),
    serviceOutcomeRead: defineRoute(
      {
        method: 'GET',
        route: `${base}/:revisionId`,
        requires: ['database', 'auth'],
        handle: async (c) => {
          const params = new URL(c.request.url).searchParams
          if (new Set(params.keys()).size !== [...params.keys()].length)
            throw new PlatformError('MALFORMED_REQUEST')
          const q = readQuery.safeParse(Object.fromEntries(params))
          if (!q.success) throw new PlatformError('MALFORMED_REQUEST')
          const context = {
            actor: await d.currentActor.current(),
            requestId: c.requestId,
            now: d.requestNow?.() ?? new Date(),
          }
          return {
            status: 200,
            body: await serviceOutcomes.read(
              context,
              { organizationId: id(c.params, 'organizationId'), dataMode: q.data.dataMode },
              id(c.params, 'serviceId'),
              q.data.kind,
              id(c.params, 'revisionId'),
            ),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      d,
    ),
  }
}
