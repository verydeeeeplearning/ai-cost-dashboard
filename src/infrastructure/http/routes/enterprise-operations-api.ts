import 'server-only'
import { z } from 'zod'
import {
  EnterpriseOperations,
  type OperatingDependencies,
  type OperatingEditFields,
  type OperatingEdit,
  type OperatingEventInput,
} from '@/application/enterprise/use-cases/enterprise-operations'
import type { OperatingTransactionalPorts } from '@/application/enterprise/ports/operating-unit-of-work'
import { operatingToJson } from '@/application/enterprise/dtos/operating-records'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { OperatingRecordKind } from '@/domain/enterprise/operating-revisions'
import {
  enterpriseUuidSchema,
  enterpriseDataModeSchema,
  enterpriseQuantitySchema,
  enterpriseEvidenceRefSchema,
  enterpriseDecimalSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import {
  operatingModelFieldsSchema,
  operatingAssistedFieldsSchema,
  operatingDemandFieldsSchema,
  operatingPricingSchema,
  operatingEventInputSchema,
} from '@/infrastructure/persistence/enterprise-operating-schema'
import {
  defineMutationRoute,
  defineRoute,
  type MutationRouteDependencies,
  type RouteParams,
} from '../route'
export interface EnterpriseOperationsApiDependencies
  extends OperatingDependencies, MutationRouteDependencies<OperatingTransactionalPorts> {}
const uuid = enterpriseUuidSchema.transform((value) => value.toLowerCase())
const commonFields = {
  name: z.string().trim().min(1).max(200),
  evidenceRefs: z.array(enterpriseEvidenceRefSchema).max(1000),
}
export const operatingModelEditSchema = z
  .strictObject({
    ...commonFields,
    serviceId: uuid,
    serviceRevisionId: uuid,
    model: operatingModelFieldsSchema,
    assisted: operatingAssistedFieldsSchema,
    laborDatasetRevisionId: uuid.nullable(),
    pricing: operatingPricingSchema.nullable(),
  })
  .transform((fields) => ({ ...fields, kind: 'operating_model' as const }))
export const operatingDemandEditSchema = z
  .strictObject({ ...commonFields, operatingRevisionId: uuid, policy: operatingDemandFieldsSchema })
  .transform((fields) => ({ ...fields, kind: 'demand_policy' as const }))
export const operatingRedeploymentEditSchema = z
  .strictObject({
    ...commonFields,
    operatingRevisionId: uuid,
    sources: z
      .array(
        z.strictObject({
          capacityId: z.string().min(1).max(200),
          minutes: enterpriseDecimalSchema,
        }),
      )
      .min(1)
      .max(1000),
  })
  .transform((fields) => ({ ...fields, kind: 'redeployment_plan' as const }))
const readQuery = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  revisionId: uuid.optional(),
})
const sensitivitySchema = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  revisionIds: z.array(uuid).min(1).max(100),
  baselineRevisionId: uuid,
  scenarios: z
    .array(
      z.strictObject({
        id: z.string().min(1).max(200),
        demand: enterpriseQuantitySchema,
        exchangeRate: enterpriseDecimalSchema,
        sourceCurrency: z.string().regex(/^[A-Z]{3}$/),
        reportCurrency: z.string().regex(/^[A-Z]{3}$/),
      }),
    )
    .min(1)
    .max(100),
})
function query(request: Request) {
  const params = new URL(request.url).searchParams
  if (new Set(params.keys()).size !== [...params.keys()].length)
    throw new PlatformError('MALFORMED_REQUEST')
  const parsed = readQuery.safeParse(Object.fromEntries(params))
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data
}
function routeId(params: RouteParams, key: string) {
  const parsed = uuid.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data
}
export function createEnterpriseOperationsRoutes(deps: EnterpriseOperationsApiDependencies) {
  const commands = new EnterpriseOperations(deps),
    base = '/api/organizations/:organizationId/enterprise'
  const scope = (params: RouteParams, dataMode: EnterpriseScope['dataMode']): EnterpriseScope => ({
    organizationId: routeId(params, 'organizationId'),
    dataMode,
  })
  const context = async (): Promise<RequestContext> => ({
    actor: await deps.currentActor.current(),
    requestId: deps.requestId(),
    now: deps.requestNow?.() ?? new Date(),
  })
  function edits(
    kind: OperatingRecordKind,
    segment: string,
    schema: z.ZodType<OperatingEditFields>,
  ) {
    const createBody = z.strictObject({ dataMode: enterpriseDataModeSchema, fields: schema }),
      reviseBody = createBody.extend({
        expectedRevisionId: uuid,
        expectedGeneration: z.number().int().positive(),
      })
    const create = defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/${segment}`,
        schema: createBody,
        authorizeReplay: (ctx) => {
          if (!ctx.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          return commands.authorizeReplay(
            ctx,
            { scope: scope(ctx.params, ctx.body.dataMode), fields: ctx.body.fields },
            ctx.transaction,
          )
        },
        handle: async (ctx) => ({
          status: 201,
          body: operatingToJson(
            await commands.save(
              ctx,
              { scope: scope(ctx.params, ctx.body.dataMode), fields: ctx.body.fields },
              ctx.transaction,
            ),
          ),
        }),
      },
      deps,
    )
    const revise = defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/${segment}/:recordId/revisions`,
        schema: reviseBody,
        authorizeReplay: (ctx) => {
          if (!ctx.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          return commands.authorizeReplay(
            ctx,
            {
              scope: scope(ctx.params, ctx.body.dataMode),
              recordId: routeId(ctx.params, 'recordId'),
              fields: ctx.body.fields,
            },
            ctx.transaction,
          )
        },
        handle: async (ctx) => ({
          status: 201,
          body: operatingToJson(
            await commands.save(
              ctx,
              {
                scope: scope(ctx.params, ctx.body.dataMode),
                recordId: routeId(ctx.params, 'recordId'),
                expectedRevisionId: ctx.body.expectedRevisionId,
                expectedGeneration: ctx.body.expectedGeneration,
                fields: ctx.body.fields,
              },
              ctx.transaction,
            ),
          ),
        }),
      },
      deps,
    )
    const read = defineRoute(
      {
        method: 'GET',
        route: `${base}/${segment}/:recordId`,
        requires: ['database', 'auth'],
        handle: async (ctx) => {
          const input = query(ctx.request)
          return {
            status: 200,
            body: operatingToJson(
              await commands.read(
                await context(),
                scope(ctx.params, input.dataMode),
                routeId(ctx.params, 'recordId'),
                kind,
                input.revisionId,
              ),
            ),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      deps,
    )
    return { create, revise, read }
  }
  const model = edits('operating_model', 'operating-models', operatingModelEditSchema),
    demand = edits('demand_policy', 'demand-policies', operatingDemandEditSchema),
    redeployment = edits('redeployment_plan', 'redeployment-plans', operatingRedeploymentEditSchema)
  const eventBody = z.strictObject({
    dataMode: enterpriseDataModeSchema,
    expectedRevisionId: uuid,
    expectedGeneration: z.number().int().positive(),
    event: operatingEventInputSchema,
  })
  const eventInput = (
    params: RouteParams,
    body: z.output<typeof eventBody>,
  ): OperatingEventInput => ({
    ...body,
    scope: scope(params, body.dataMode),
    recordId: routeId(params, 'recordId'),
  })
  const eventAppend = defineMutationRoute(
    {
      method: 'POST',
      route: `${base}/redeployment-plans/:recordId/events`,
      schema: eventBody,
      authorizeReplay: (ctx) => {
        if (!ctx.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
        return commands.authorizeEventReplay(ctx, eventInput(ctx.params, ctx.body), ctx.transaction)
      },
      handle: async (ctx) => ({
        status: 201,
        body: operatingToJson(
          await commands.appendEvent(ctx, eventInput(ctx.params, ctx.body), ctx.transaction),
        ),
      }),
    },
    deps,
  )
  const sensitivity = defineMutationRoute(
    {
      method: 'POST',
      route: `${base}/operating-models/sensitivity`,
      schema: sensitivitySchema,
      idempotencyExempt: true,
      authorizeReplay: async () => undefined,
      handle: async (ctx) => ({
        status: 200,
        body: operatingToJson(
          await commands.sensitivity(ctx, {
            ...ctx.body,
            scope: scope(ctx.params, ctx.body.dataMode),
          }),
        ),
        headers: { 'Cache-Control': 'private, no-store' },
      }),
    },
    deps,
  )
  const list = defineRoute(
    {
      method: 'GET',
      route: `${base}/services/:serviceId/operations`,
      requires: ['database', 'auth'],
      handle: async (ctx) => {
        const input = query(ctx.request)
        if (input.revisionId) throw new PlatformError('MALFORMED_REQUEST')
        return {
          status: 200,
          body: operatingToJson(
            await commands.list(
              await context(),
              scope(ctx.params, input.dataMode),
              routeId(ctx.params, 'serviceId'),
            ),
          ),
          headers: { 'Cache-Control': 'private, no-store' },
        }
      },
    },
    deps,
  )
  return {
    modelCreate: model.create,
    modelRevise: model.revise,
    modelRead: model.read,
    demandCreate: demand.create,
    demandRevise: demand.revise,
    demandRead: demand.read,
    redeploymentCreate: redeployment.create,
    redeploymentRead: redeployment.read,
    eventAppend,
    sensitivity,
    list,
  }
}
export type EnterpriseOperationsRouteId = keyof ReturnType<typeof createEnterpriseOperationsRoutes>
export type { OperatingEdit }
