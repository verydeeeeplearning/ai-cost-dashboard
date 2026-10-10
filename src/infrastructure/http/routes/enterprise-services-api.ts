import 'server-only'
import { z } from 'zod'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import {
  assertEnterpriseWriterEnabled,
  type EnterpriseCapabilities,
} from '@/application/enterprise/capabilities'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { ReadDecisionServiceInputs } from '@/application/enterprise/use-cases/read-decision-service-inputs'
import { ReadDecisionServiceCosts } from '@/application/enterprise/use-cases/read-decision-service-costs'
import { MaterializeDecisionServiceCosts } from '@/application/enterprise/use-cases/materialize-decision-service-costs'
import type {
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import {
  enterpriseDataModeSchema,
  enterprisePeriodSchema,
  enterpriseUuidSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import {
  defineMutationRoute,
  defineRoute,
  type MutationContext,
  type MutationRouteDependencies,
  type RouteParams,
} from '../route'

export interface EnterpriseServiceApiDependencies extends MutationRouteDependencies<EnterpriseTransactionalPorts> {
  readonly unitOfWork: EnterpriseUnitOfWork
  readonly hasher: Hasher
  readonly ids: IdGenerator
  readonly capabilities: EnterpriseCapabilities
}

const fields = {
  name: z.string().trim().min(1).max(100),
  purpose: z.string().trim().min(1).max(2000),
  ownerRole: z.string().trim().min(1).max(200),
  consumerScope: z.string().trim().min(1).max(1000),
  organizationalUnitId: enterpriseUuidSchema.nullable().default(null),
  effectivePeriod: enterprisePeriodSchema,
}
const createBody = z.strictObject({ dataMode: enterpriseDataModeSchema, ...fields })
const reviseBody = createBody.extend({
  lifecycleState: z.enum(['proposed', 'active', 'suspended', 'retired']).optional(),
  outcomeDefinitionRevisionIds: z.array(enterpriseUuidSchema).max(1000).optional(),
  requirementRevisionId: enterpriseUuidSchema.nullable().optional(),
  expectedRevisionId: enterpriseUuidSchema,
  expectedGeneration: z.number().int().positive(),
})
const listQuery = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  limit: z.coerce.number().int().min(1).max(99).default(20),
  cursor: z.string().max(2048).optional(),
})
const readQuery = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  revisionId: enterpriseUuidSchema.optional(),
})
const inputsQuery = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  ...enterprisePeriodSchema.shape,
})
const costsQuery = inputsQuery.extend({
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .default('KRW'),
  recognitionBasis: z.enum(['nominal_cash', 'period_cost']).default('period_cost'),
})
const costSaveBody = costsQuery.extend({ expectedInputHash: z.string().regex(/^[a-f0-9]{64}$/) })
const cursorSchema = z.strictObject({
  version: z.literal(1),
  organizationId: enterpriseUuidSchema,
  dataMode: enterpriseDataModeSchema,
  order: z.literal('services:updatedAt-desc:id-desc:all'),
  after: z.strictObject({ updatedAt: z.iso.datetime(), id: enterpriseUuidSchema }),
})

function routeId(params: RouteParams, key: string): string {
  const parsed = enterpriseUuidSchema.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data.toLowerCase()
}
function query<T>(request: Request, schema: z.ZodType<T>): T {
  const search = new URL(request.url).searchParams
  if (new Set(search.keys()).size !== [...search.keys()].length)
    throw new PlatformError('MALFORMED_REQUEST')
  const parsed = schema.safeParse(Object.fromEntries(search))
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data
}
function afterCursor(encoded: string | undefined, scope: EnterpriseScope) {
  if (encoded === undefined) return undefined
  try {
    if (!/^[A-Za-z0-9_-]+$/.test(encoded)) throw new Error('cursor')
    const cursor = cursorSchema.parse(
      JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')),
    )
    if (cursor.organizationId !== scope.organizationId || cursor.dataMode !== scope.dataMode)
      throw new Error('scope')
    return cursor.after
  } catch {
    throw new PlatformError('MALFORMED_REQUEST')
  }
}

export function createEnterpriseServiceRoutes(dependencies: EnterpriseServiceApiDependencies) {
  const services = new BusinessServices(dependencies)
  const base = '/api/organizations/:organizationId/enterprise/services'
  const authorizeReplay = async (
    context: MutationContext<{ dataMode: 'demo' | 'customer' }, EnterpriseTransactionalPorts>,
    hasService = false,
  ) => {
    assertEnterpriseWriterEnabled(dependencies.capabilities, 'services')
    if (context.transaction === null) throw new PlatformError('INTEGRITY_VIOLATION')
    const organizationId = routeId(context.params, 'organizationId')
    await context.transaction.currentAccess.requireWriteAccess({
      actor: context.actor,
      organizationId,
      action: 'enterprise.write',
    })
    if (
      hasService &&
      (await context.transaction.services.getById(
        { organizationId, dataMode: context.body.dataMode },
        routeId(context.params, 'serviceId'),
      )) === null
    )
      throw new PlatformError('NOT_FOUND')
  }
  return {
    serviceDecisionCostsSave: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/:serviceId/decision-costs`,
        schema: costSaveBody,
        authorizeReplay: (context) => {
          if (!context.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          const { dataMode, currency, recognitionBasis, expectedInputHash, ...period } =
            context.body
          return new MaterializeDecisionServiceCosts(dependencies).authorizeReplay(
            context,
            {
              scope: { organizationId: routeId(context.params, 'organizationId'), dataMode },
              serviceId: routeId(context.params, 'serviceId'),
              period,
              currency,
              recognitionBasis,
              expectedInputHash,
            },
            context.transaction,
          )
        },
        handle: async (context) => {
          if (!context.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          const { dataMode, currency, recognitionBasis, expectedInputHash, ...period } =
            context.body
          return {
            status: 201,
            body: await new MaterializeDecisionServiceCosts(dependencies).execute(
              context,
              {
                scope: { organizationId: routeId(context.params, 'organizationId'), dataMode },
                serviceId: routeId(context.params, 'serviceId'),
                period,
                currency,
                recognitionBasis,
                expectedInputHash,
              },
              context.transaction,
            ),
          }
        },
      },
      dependencies,
    ),
    serviceDecisionCosts: defineRoute(
      {
        method: 'GET',
        route: `${base}/:serviceId/decision-costs`,
        requires: ['database', 'auth'],
        handle: async (context) => {
          const { dataMode, currency, recognitionBasis, ...period } = query(
            context.request,
            costsQuery,
          )
          return {
            status: 200,
            body: await new ReadDecisionServiceCosts(dependencies).execute(
              {
                actor: await dependencies.currentActor.current(),
                requestId: context.requestId,
                now: dependencies.requestNow?.() ?? new Date(),
              },
              {
                scope: { organizationId: routeId(context.params, 'organizationId'), dataMode },
                serviceId: routeId(context.params, 'serviceId'),
                period,
                currency,
                recognitionBasis,
              },
            ),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      dependencies,
    ),
    serviceDecisionInputs: defineRoute(
      {
        method: 'GET',
        route: `${base}/:serviceId/decision-inputs`,
        requires: ['database', 'auth'],
        handle: async (context) => {
          const { dataMode, ...period } = query(context.request, inputsQuery)
          return {
            status: 200,
            body: await new ReadDecisionServiceInputs(dependencies).execute(
              {
                actor: await dependencies.currentActor.current(),
                requestId: context.requestId,
                now: dependencies.requestNow?.() ?? new Date(),
              },
              {
                scope: { organizationId: routeId(context.params, 'organizationId'), dataMode },
                serviceId: routeId(context.params, 'serviceId'),
                period,
              },
            ),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      dependencies,
    ),
    servicesCreate: defineMutationRoute(
      {
        method: 'POST',
        route: base,
        schema: createBody,
        authorizeReplay,
        handle: async (context) => {
          const { dataMode, ...serviceFields } = context.body
          const view = await services.create(
            context,
            {
              scope: { organizationId: routeId(context.params, 'organizationId'), dataMode },
              fields: serviceFields,
            },
            context.transaction,
          )
          return { status: 201, body: view }
        },
      },
      dependencies,
    ),
    serviceRevise: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/:serviceId/revisions`,
        schema: reviseBody,
        authorizeReplay: (context) => authorizeReplay(context, true),
        handle: async (context) => {
          const { dataMode, expectedRevisionId, expectedGeneration, ...serviceFields } =
            context.body
          return {
            status: 201,
            body: await services.revise(
              context,
              {
                scope: { organizationId: routeId(context.params, 'organizationId'), dataMode },
                serviceId: routeId(context.params, 'serviceId'),
                expectedRevisionId,
                expectedGeneration,
                fields: serviceFields,
              },
              context.transaction,
            ),
          }
        },
      },
      dependencies,
    ),
    serviceRead: defineRoute(
      {
        method: 'GET',
        route: `${base}/:serviceId`,
        requires: ['database', 'auth'],
        handle: async (context) => {
          const parsed = query(context.request, readQuery)
          const body = await services.read(
            {
              actor: await dependencies.currentActor.current(),
              requestId: context.requestId,
              now: dependencies.requestNow?.() ?? new Date(),
            },
            {
              scope: {
                organizationId: routeId(context.params, 'organizationId'),
                dataMode: parsed.dataMode,
              },
              serviceId: routeId(context.params, 'serviceId'),
              ...(parsed.revisionId === undefined ? {} : { revisionId: parsed.revisionId }),
            },
          )
          return { status: 200, body, headers: { 'Cache-Control': 'private, no-store' } }
        },
      },
      dependencies,
    ),
    servicesList: defineRoute(
      {
        method: 'GET',
        route: base,
        requires: ['database', 'auth'],
        handle: async (context) => {
          const parsed = query(context.request, listQuery)
          const scope = {
            organizationId: routeId(context.params, 'organizationId'),
            dataMode: parsed.dataMode,
          }
          const after = afterCursor(parsed.cursor, scope)
          const views = await services.list(
            {
              actor: await dependencies.currentActor.current(),
              requestId: context.requestId,
              now: dependencies.requestNow?.() ?? new Date(),
            },
            { scope, limit: parsed.limit + 1, ...(after === undefined ? {} : { after }) },
          )
          const items = views.slice(0, parsed.limit)
          const last = items.at(-1)?.service
          const nextCursor =
            views.length > parsed.limit && last
              ? Buffer.from(
                  JSON.stringify({
                    version: 1,
                    ...scope,
                    order: 'services:updatedAt-desc:id-desc:all',
                    after: { updatedAt: last.updatedAt, id: last.id },
                  }),
                ).toString('base64url')
              : null
          return {
            status: 200,
            body: { items, nextCursor },
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      dependencies,
    ),
  }
}
