import 'server-only'
import { z } from 'zod'
import {
  WorkloadMappings,
  type WorkloadMappingDependencies,
} from '@/application/enterprise/use-cases/workload-mappings'
import type { WorkloadMappingTransactionalPorts } from '@/application/enterprise/ports/workload-mapping-unit-of-work'
import type {
  WorkloadBindingFields,
  WorkloadSplitFields,
} from '@/application/enterprise/dtos/workload-mapping'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import {
  enterpriseUuidSchema,
  enterpriseQuantitySchema,
  enterpriseDataModeSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import {
  workloadBindingFieldsSchema,
  workloadSplitFieldsSchema,
} from '@/infrastructure/persistence/enterprise-workload-mapping-schema'
import {
  defineMutationRoute,
  defineRoute,
  type MutationRouteDependencies,
  type RouteParams,
} from '../route'
export interface WorkloadMappingApiDependencies
  extends
    WorkloadMappingDependencies,
    MutationRouteDependencies<WorkloadMappingTransactionalPorts> {}
const uuid = enterpriseUuidSchema.transform((v) => v.toLowerCase())
export const workloadRegistrationFieldsSchema = z.strictObject({
  projectId: uuid,
  scenarioRevisionId: uuid,
  expectedScenarioHeadRevisionId: uuid,
  expectedInputHash: z.string().regex(/^[a-f0-9]{64}$/),
  projectWorkloadId: uuid.optional(),
  templateWorkloadId: z.string().trim().min(1).max(200),
  quantity: enterpriseQuantitySchema,
  assumptionReason: z.string().trim().min(1).max(2000),
})
function routeId(params: RouteParams, key: string) {
  const value = uuid.safeParse(params[key])
  if (!value.success) throw new PlatformError('MALFORMED_REQUEST')
  return value.data
}
function query<T>(request: Request, schema: z.ZodType<T>) {
  const entries = new URL(request.url).searchParams
  if (new Set(entries.keys()).size !== [...entries.keys()].length)
    throw new PlatformError('MALFORMED_REQUEST')
  const v = schema.safeParse(Object.fromEntries(entries))
  if (!v.success) throw new PlatformError('MALFORMED_REQUEST')
  return v.data
}
export function createWorkloadMappingRoutes(deps: WorkloadMappingApiDependencies) {
  const commands = new WorkloadMappings(deps),
    base = '/api/organizations/:organizationId/enterprise',
    scope = (p: RouteParams, dataMode: 'demo' | 'customer') => ({
      organizationId: routeId(p, 'organizationId'),
      dataMode,
    }),
    context = async (): Promise<RequestContext> => ({
      actor: await deps.currentActor.current(),
      requestId: deps.requestId(),
      now: deps.requestNow?.() ?? new Date(),
    })
  const registerBody = z.strictObject({
    dataMode: enterpriseDataModeSchema,
    fields: workloadRegistrationFieldsSchema,
  })
  const register = defineMutationRoute(
    {
      method: 'POST',
      route: `${base}/project-workloads`,
      schema: registerBody,
      authorizeReplay: (ctx) => {
        if (!ctx.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
        return commands.authorizeRegistrationReplay(
          ctx,
          { scope: scope(ctx.params, ctx.body.dataMode), fields: ctx.body.fields },
          ctx.transaction,
        )
      },
      handle: async (ctx) => ({
        status: 201,
        body: await commands.register(
          ctx,
          { scope: scope(ctx.params, ctx.body.dataMode), fields: ctx.body.fields },
          ctx.transaction,
        ),
      }),
    },
    deps,
  )
  function edits<K extends 'binding' | 'split_policy'>(
    kind: K,
    segment: string,
    schema: z.ZodType<K extends 'binding' ? WorkloadBindingFields : WorkloadSplitFields>,
  ) {
    const createBody = z.strictObject({ dataMode: enterpriseDataModeSchema, fields: schema }),
      reviseBody = createBody.extend({
        expectedRevisionId: uuid,
        expectedGeneration: z.number().int().positive(),
      })
    const input = (p: RouteParams, body: z.infer<typeof createBody>) =>
      ({ scope: scope(p, body.dataMode), kind, fields: body.fields }) as Parameters<
        WorkloadMappings['save']
      >[1]
    const create = defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/${segment}`,
        schema: createBody,
        authorizeReplay: (ctx) => {
          if (!ctx.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          return commands.authorizeReplay(ctx, input(ctx.params, ctx.body), ctx.transaction)
        },
        handle: async (ctx) => ({
          status: 201,
          body: await commands.save(ctx, input(ctx.params, ctx.body), ctx.transaction),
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
            { ...input(ctx.params, ctx.body), recordId: routeId(ctx.params, 'recordId') },
            ctx.transaction,
          )
        },
        handle: async (ctx) => ({
          status: 201,
          body: await commands.save(
            ctx,
            {
              ...input(ctx.params, ctx.body),
              recordId: routeId(ctx.params, 'recordId'),
              expectedRevisionId: ctx.body.expectedRevisionId,
              expectedGeneration: ctx.body.expectedGeneration,
            },
            ctx.transaction,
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
          const q = query(
            ctx.request,
            z.strictObject({ dataMode: enterpriseDataModeSchema, revisionId: uuid.optional() }),
          )
          return {
            status: 200,
            body: await commands.readBinding(
              await context(),
              scope(ctx.params, q.dataMode),
              routeId(ctx.params, 'recordId'),
              kind,
              q.revisionId,
            ),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      deps,
    )
    return { create, revise, read }
  }
  const bindings = edits('binding', 'workload-bindings', workloadBindingFieldsSchema),
    policies = edits('split_policy', 'workload-split-policies', workloadSplitFieldsSchema)
  const registration = defineRoute(
    {
      method: 'GET',
      route: `${base}/project-workloads/:projectWorkloadId`,
      requires: ['database', 'auth'],
      handle: async (ctx) => {
        const q = query(
          ctx.request,
          z.strictObject({ dataMode: enterpriseDataModeSchema, scenarioRevisionId: uuid }),
        )
        return {
          status: 200,
          body: await commands.registration(
            await context(),
            scope(ctx.params, q.dataMode),
            routeId(ctx.params, 'projectWorkloadId'),
            q.scenarioRevisionId,
          ),
          headers: { 'Cache-Control': 'private, no-store' },
        }
      },
    },
    deps,
  )
  const source = defineRoute(
    {
      method: 'GET',
      route: `${base}/projects/:projectId/scenario-revisions/:scenarioRevisionId/workload-source`,
      requires: ['database', 'auth'],
      handle: async (ctx) => {
        const q = query(ctx.request, z.strictObject({ dataMode: enterpriseDataModeSchema }))
        return {
          status: 200,
          body: await commands.scenarioSource(
            await context(),
            scope(ctx.params, q.dataMode),
            routeId(ctx.params, 'projectId'),
            routeId(ctx.params, 'scenarioRevisionId'),
          ),
          headers: { 'Cache-Control': 'private, no-store' },
        }
      },
    },
    deps,
  )
  const list = defineRoute(
    {
      method: 'GET',
      route: `${base}/project-workloads/:projectWorkloadId/workload-bindings`,
      requires: ['database', 'auth'],
      handle: async (ctx) => {
        const q = query(
          ctx.request,
          z.strictObject({ dataMode: enterpriseDataModeSchema, scenarioRevisionId: uuid }),
        )
        return {
          status: 200,
          body: await commands.listBindings(
            await context(),
            scope(ctx.params, q.dataMode),
            routeId(ctx.params, 'projectWorkloadId'),
            q.scenarioRevisionId,
          ),
          headers: { 'Cache-Control': 'private, no-store' },
        }
      },
    },
    deps,
  )
  return {
    register,
    registration,
    source,
    list,
    createBinding: bindings.create,
    reviseBinding: bindings.revise,
    readBinding: bindings.read,
    createSplitPolicy: policies.create,
    reviseSplitPolicy: policies.revise,
    readSplitPolicy: policies.read,
  }
}
