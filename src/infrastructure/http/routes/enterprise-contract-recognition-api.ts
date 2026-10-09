import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import { ContractRecognitionPolicies } from '@/application/enterprise/use-cases/contract-recognition-policies'
import { contractRecognitionFieldsSchema } from '@/infrastructure/persistence/contract-recognition-policy-schema'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import {
  enterpriseDataModeSchema,
  enterpriseUuidSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import type { EnterpriseInvestmentApiDependencies } from './enterprise-investments-api'
import type { EnterpriseCurrentReadAccessReader } from '@/application/enterprise/ports/current-access-reader'
import { defineMutationRoute, defineRoute, type RouteParams } from '../route'

export function createContractRecognitionPolicyRoutes(
  deps: EnterpriseInvestmentApiDependencies & {
    readonly currentAccess: EnterpriseCurrentReadAccessReader
  },
) {
  const commands = new ContractRecognitionPolicies(deps)
  const scope = (p: RouteParams, dataMode: 'demo' | 'customer') => ({
    organizationId: enterpriseUuidSchema.parse(p.organizationId),
    dataMode,
  })
  const body = z.strictObject({
    dataMode: enterpriseDataModeSchema,
    expectedRevisionId: enterpriseUuidSchema,
    expectedGeneration: z.number().int().positive(),
    fields: contractRecognitionFieldsSchema,
  })
  const edit = (p: RouteParams, b: z.infer<typeof body>) => ({
    ...b,
    scope: scope(p, b.dataMode),
    contractId: enterpriseUuidSchema.parse(p.contractId),
  })
  return {
    revise: defineMutationRoute(
      {
        method: 'POST',
        route:
          '/api/organizations/:organizationId/enterprise/contracts/:contractId/recognition-policies',
        schema: body,
        authorizeReplay: async (c) => {
          if (!c.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await commands.authorizeReplay(c, edit(c.params, c.body), c.transaction)
        },
        handle: async (c) => ({
          status: 201,
          body: investmentToJson(await commands.execute(c, edit(c.params, c.body), c.transaction)),
          headers: { 'Cache-Control': 'private, no-store' },
        }),
      },
      deps,
    ),
    read: defineRoute(
      {
        method: 'GET',
        route:
          '/api/organizations/:organizationId/enterprise/contract-recognition-policies/:policyRevisionId',
        requires: ['database', 'auth'],
        handle: async (c) => {
          const query = new URL(c.request.url).searchParams
          const names = [...query.keys()]
          if (new Set(names).size !== names.length) throw new PlatformError('VALIDATION_FAILED')
          const q = z
            .strictObject({
              dataMode: enterpriseDataModeSchema,
              contractRevisionId: enterpriseUuidSchema,
            })
            .parse(Object.fromEntries(query))
          const value = await commands.readStored(
            {
              actor: await deps.currentActor.current(),
              requestId: c.requestId,
              now: deps.requestNow?.() ?? new Date(),
            },
            scope(c.params, q.dataMode),
            q.contractRevisionId,
            enterpriseUuidSchema.parse(c.params.policyRevisionId),
          )
          if (!value) throw new PlatformError('NOT_FOUND')
          return { status: 200, body: value, headers: { 'Cache-Control': 'private, no-store' } }
        },
      },
      deps,
    ),
  }
}
