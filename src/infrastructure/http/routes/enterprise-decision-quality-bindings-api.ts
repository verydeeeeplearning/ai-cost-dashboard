import 'server-only'
import { z } from 'zod'
import { DecisionServiceQualityBindings } from '@/application/enterprise/use-cases/decision-service-quality-bindings'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  decisionServiceQualityBindingCodec,
  decisionServiceQualityBindingRegistrationSchema,
} from '@/infrastructure/persistence/decision-service-quality-binding-schema'
import {
  enterpriseDataModeSchema,
  enterpriseUuidSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import type { EnterpriseDecisionApiDependencies } from './enterprise-decisions-api'
import { defineMutationRoute, type RouteParams } from '../route'

const uuid = enterpriseUuidSchema.transform((value) => value.toLowerCase())
const registration = decisionServiceQualityBindingRegistrationSchema.extend({
  dataMode: enterpriseDataModeSchema,
})
const withdrawal = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  expectedStateRevisionId: uuid,
  expectedGeneration: z.number().int().positive().safe(),
  reason: decisionServiceQualityBindingRegistrationSchema.shape.reason,
})
function id(params: RouteParams, key: string) {
  const parsed = uuid.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data
}
export function createDecisionQualityBindingRoutes(deps: EnterpriseDecisionApiDependencies) {
  const bindings = new DecisionServiceQualityBindings({
    ...deps,
    codec: decisionServiceQualityBindingCodec,
  })
  const scope = (params: RouteParams, dataMode: 'demo' | 'customer') => ({
    organizationId: id(params, 'organizationId'),
    dataMode,
  })
  const base = '/api/organizations/:organizationId/enterprise/service-quality-bindings'
  const headers = { 'Cache-Control': 'private, no-store' }
  return {
    qualityBindingRegister: defineMutationRoute(
      {
        method: 'POST',
        route: base,
        schema: registration,
        maxBodyBytes: 4000,
        authorizeReplay: async (ctx) => {
          if (!ctx.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          const { dataMode, ...fields } = ctx.body
          await bindings.authorizeRegistrationReplay(
            ctx,
            { scope: scope(ctx.params, dataMode), fields },
            ctx.transaction,
          )
        },
        handle: async (ctx) => {
          if (!ctx.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          const { dataMode, ...fields } = ctx.body
          return {
            status: 201,
            headers,
            body: await bindings.register(
              ctx,
              { scope: scope(ctx.params, dataMode), fields },
              ctx.transaction,
            ),
          }
        },
      },
      deps,
    ),
    qualityBindingWithdraw: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/:bindingRevisionId/withdraw`,
        schema: withdrawal,
        maxBodyBytes: 4000,
        authorizeReplay: async (ctx) => {
          if (!ctx.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          const { dataMode, ...input } = ctx.body
          await bindings.authorizeWithdrawalReplay(
            ctx,
            {
              ...input,
              scope: scope(ctx.params, dataMode),
              bindingRevisionId: id(ctx.params, 'bindingRevisionId'),
            },
            ctx.transaction,
          )
        },
        handle: async (ctx) => {
          if (!ctx.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          const { dataMode, ...input } = ctx.body
          return {
            status: 201,
            headers,
            body: await bindings.withdraw(
              ctx,
              {
                ...input,
                scope: scope(ctx.params, dataMode),
                bindingRevisionId: id(ctx.params, 'bindingRevisionId'),
              },
              ctx.transaction,
            ),
          }
        },
      },
      deps,
    ),
  }
}
