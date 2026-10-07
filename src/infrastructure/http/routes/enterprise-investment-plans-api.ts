import 'server-only'
import { z } from 'zod'
import { EnterpriseInvestmentPlans } from '@/application/enterprise/use-cases/investment-plans'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import {
  enterpriseDataModeSchema,
  enterpriseUuidSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import {
  consumptionInputSchema,
  capitalPlanSchema,
} from '@/infrastructure/persistence/enterprise-investment-plan-schema'
import { investmentCashEventSchema } from '@/infrastructure/persistence/enterprise-investment-schema'
import { defineMutationRoute, defineRoute, type RouteParams } from '../route'
import type { EnterpriseInvestmentApiDependencies } from './enterprise-investments-api'
const omitScope = { organizationId: true, dataMode: true } as const
const payment = investmentCashEventSchema.omit({ ...omitScope, originRevision: true })
export const investmentConsumptionFieldsSchema = consumptionInputSchema
  .omit({ ...omitScope, closing: true, events: true })
  .extend({
    events: z
      .array(
        consumptionInputSchema.shape.events.element.omit({ ...omitScope, contractRevision: true }),
      )
      .max(10000),
  })
const plan = z.discriminatedUnion('kind', [
  capitalPlanSchema.options[0].omit({ ...omitScope, revision: true }),
  capitalPlanSchema.options[1].omit({ ...omitScope, revision: true }),
])
export const investmentCapitalFieldsSchema = z.strictObject({
  name: z.string().trim().min(1).max(200),
  plan,
  period: consumptionInputSchema.shape.period,
  recognitionMonths: z.number().int().min(0).max(1200),
  managementPolicy: z.literal('straight_line_management'),
  payments: z.array(payment).max(10000),
  quotedSale: z
    .strictObject({
      event: payment,
      quotationEvidence: consumptionInputSchema.shape.events.element.shape.evidence,
    })
    .nullable(),
})
function id(params: RouteParams, key: string) {
  const result = enterpriseUuidSchema.safeParse(params[key])
  if (!result.success) throw new PlatformError('MALFORMED_REQUEST')
  return result.data.toLowerCase()
}
export function createEnterpriseInvestmentPlanRoutes(
  dependencies: EnterpriseInvestmentApiDependencies,
) {
  const commands = new EnterpriseInvestmentPlans(dependencies)
  const base = '/api/organizations/:organizationId/enterprise'
  const scope = (params: RouteParams, dataMode: EnterpriseScope['dataMode']) => ({
    organizationId: id(params, 'organizationId'),
    dataMode,
  })
  const capital = z.strictObject({
    dataMode: enterpriseDataModeSchema,
    fields: investmentCapitalFieldsSchema,
  })
  const consumption = z.strictObject({
    dataMode: enterpriseDataModeSchema,
    fields: investmentConsumptionFieldsSchema,
  })
  const expectation = {
    expectedRevisionId: enterpriseUuidSchema,
    expectedGeneration: z.number().int().positive(),
  }
  const capitalRevise = capital.extend(expectation),
    consumptionRevise = consumption.extend(expectation)
  const read = (kind: 'capital' | 'consumption', key: string) =>
    defineRoute(
      {
        method: 'GET',
        route: `${base}/${kind === 'capital' ? 'capital-plans' : 'contract-consumptions'}/:${key}`,
        requires: ['database', 'auth'],
        handle: async (context) => {
          const params = new URL(context.request.url).searchParams
          if (new Set(params.keys()).size !== [...params.keys()].length)
            throw new PlatformError('MALFORMED_REQUEST')
          const query = z
            .strictObject({
              dataMode: enterpriseDataModeSchema,
              revisionId: enterpriseUuidSchema.optional(),
            })
            .safeParse(Object.fromEntries(params))
          if (!query.success) throw new PlatformError('MALFORMED_REQUEST')
          return {
            status: 200,
            body: investmentToJson(
              await commands.read(
                {
                  actor: await dependencies.currentActor.current(),
                  requestId: context.requestId,
                  now: dependencies.requestNow?.() ?? new Date(),
                },
                {
                  scope: scope(context.params, query.data.dataMode),
                  entityId: id(context.params, key),
                  ...(query.data.revisionId ? { revisionId: query.data.revisionId } : {}),
                },
                kind,
              ),
            ),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      dependencies,
    )
  return {
    capitalCreate: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/capital-plans`,
        schema: capital,
        authorizeReplay: async (context) => {
          if (!context.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await commands.authorizeReplay(
            context,
            { scope: scope(context.params, context.body.dataMode), fields: context.body.fields },
            context.transaction,
            'capital',
          )
        },
        handle: async (context) => ({
          status: 201,
          body: investmentToJson(
            await commands.reviseCapital(
              context,
              { scope: scope(context.params, context.body.dataMode), fields: context.body.fields },
              context.transaction,
            ),
          ),
        }),
      },
      dependencies,
    ),
    capitalRevise: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/capital-plans/:capitalPlanId/revisions`,
        schema: capitalRevise,
        authorizeReplay: async (context) => {
          if (!context.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await commands.authorizeReplay(
            context,
            {
              scope: scope(context.params, context.body.dataMode),
              entityId: id(context.params, 'capitalPlanId'),
              ...context.body,
            },
            context.transaction,
            'capital',
          )
        },
        handle: async (context) => ({
          status: 201,
          body: investmentToJson(
            await commands.reviseCapital(
              context,
              {
                scope: scope(context.params, context.body.dataMode),
                entityId: id(context.params, 'capitalPlanId'),
                ...context.body,
              },
              context.transaction,
            ),
          ),
        }),
      },
      dependencies,
    ),
    capitalRead: read('capital', 'capitalPlanId'),
    consumptionCreate: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/commercial-contracts/:contractId/consumptions`,
        schema: consumption,
        authorizeReplay: async (context) => {
          if (!context.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await commands.authorizeReplay(
            context,
            { scope: scope(context.params, context.body.dataMode), fields: context.body.fields },
            context.transaction,
            'consumption',
          )
        },
        handle: async (context) => ({
          status: 201,
          body: investmentToJson(
            await commands.reviseConsumption(
              context,
              {
                scope: scope(context.params, context.body.dataMode),
                contractId: id(context.params, 'contractId'),
                fields: context.body.fields,
              },
              context.transaction,
            ),
          ),
        }),
      },
      dependencies,
    ),
    consumptionRevise: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/commercial-contracts/:contractId/consumptions/:consumptionId/revisions`,
        schema: consumptionRevise,
        authorizeReplay: async (context) => {
          if (!context.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await commands.authorizeReplay(
            context,
            {
              scope: scope(context.params, context.body.dataMode),
              entityId: id(context.params, 'consumptionId'),
              ...context.body,
            },
            context.transaction,
            'consumption',
          )
        },
        handle: async (context) => ({
          status: 201,
          body: investmentToJson(
            await commands.reviseConsumption(
              context,
              {
                scope: scope(context.params, context.body.dataMode),
                contractId: id(context.params, 'contractId'),
                entityId: id(context.params, 'consumptionId'),
                ...context.body,
              },
              context.transaction,
            ),
          ),
        }),
      },
      dependencies,
    ),
    consumptionRead: read('consumption', 'consumptionId'),
  }
}
