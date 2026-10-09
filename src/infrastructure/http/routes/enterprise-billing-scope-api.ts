import 'server-only'
import { z } from 'zod'
import {
  BillingProduction,
  type BillingProductionDependencies,
} from '@/application/enterprise/use-cases/billing-production'
import { CompareBillingScope } from '@/application/enterprise/use-cases/compare-billing-scope'
import { MaterializeBillingLedger } from '@/application/enterprise/use-cases/materialize-billing-ledger'
import { billingLedgerMaterializeInputSchema } from '@/infrastructure/persistence/billing-ledger-materialization-schema'
import type { BillingProductionTransactionalPorts } from '@/application/enterprise/ports/billing-production-unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import { billingMappingFieldsSchema } from '@/infrastructure/persistence/billing-scope-mapping-schema'
import {
  enterpriseUuidSchema,
  enterpriseDataModeSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import {
  defineMutationRoute,
  defineRoute,
  type MutationRouteDependencies,
  type RouteParams,
} from '../route'
export interface BillingProductionApiDependencies
  extends
    BillingProductionDependencies,
    MutationRouteDependencies<BillingProductionTransactionalPorts> {}
const uuid = enterpriseUuidSchema.transform((v) => v.toLowerCase())
function id(params: RouteParams, key: string) {
  const v = uuid.safeParse(params[key])
  if (!v.success) throw new PlatformError('MALFORMED_REQUEST')
  return v.data
}
function query<T>(request: Request, schema: z.ZodType<T>) {
  const params = new URL(request.url).searchParams
  if (new Set(params.keys()).size !== [...params.keys()].length)
    throw new PlatformError('MALFORMED_REQUEST')
  const v = schema.safeParse(Object.fromEntries(params))
  if (!v.success) throw new PlatformError('MALFORMED_REQUEST')
  return v.data
}
export function createBillingProductionRoutes(deps: BillingProductionApiDependencies) {
  const commands = new BillingProduction(deps),
    materialize = new MaterializeBillingLedger(deps),
    compare = new CompareBillingScope(deps),
    base = '/api/organizations/:organizationId/enterprise',
    context = async () => ({
      actor: await deps.currentActor.current(),
      requestId: deps.requestId(),
      now: deps.requestNow?.() ?? new Date(),
    })
  const privateResult = (body: unknown) => ({
    status: 200,
    body,
    headers: { 'cache-control': 'private, no-store' },
  })
  const fixtures = defineRoute(
    {
      method: 'GET',
      route: `${base}/billing-demo-fixtures`,
      requires: ['database', 'auth'],
      handle: async ({ request, params }) => {
        query(request, z.strictObject({ dataMode: z.literal('demo') }))
        const organizationId = id(params, 'organizationId'),
          c = await context()
        await deps.unitOfWork.readSnapshot((tx) =>
          tx.currentAccess.requireReadAccess({
            actor: c.actor,
            organizationId,
            action: 'enterprise.read',
            references: [{ kind: 'organization', organizationId, dataKind: 'billing' }],
          }),
        )
        return privateResult(deps.fixtureReader.list())
      },
    },
    deps,
  )
  const demoImport = defineMutationRoute(
    {
      method: 'POST',
      route: `${base}/billing-demo-imports`,
      schema: z.strictObject({ fixtureId: z.string().min(1).max(100) }),
      authorizeReplay: async (ctx) => {
        if (!ctx.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
        await commands.authorizeReplay(
          ctx,
          { organizationId: id(ctx.params, 'organizationId'), dataMode: 'demo' },
          ctx.transaction,
        )
        const fixture = deps.fixtureReader.get(ctx.body.fixtureId),
          run = await ctx.transaction.ingestion.findRunByDedupKey(
            `billing-upload:org:${id(ctx.params, 'organizationId')}:${fixture.rawBytesHash}`,
          )
        if (run) {
          const imported = await ctx.transaction.billing.findImportByRun(
              id(ctx.params, 'organizationId'),
              run.id,
            ),
            a = imported
              ? await ctx.transaction.billingMappings.admissionForImport(
                  { organizationId: id(ctx.params, 'organizationId'), dataMode: 'demo' },
                  imported.id,
                )
              : null
          if (!a) throw new PlatformError('INTEGRITY_VIOLATION')
          await ctx.transaction.evidence.requireCurrentRights(
            { scope: 'organization', organizationId: a.organizationId, dataMode: a.dataMode },
            a.source.id,
            ['read', 'store', 'process'],
            deps.clock.now(),
          )
        }
      },
      handle: async (ctx) => ({
        status: 201,
        body: await commands.preview(
          ctx,
          id(ctx.params, 'organizationId'),
          ctx.body.fixtureId,
          ctx.transaction,
        ),
      }),
    },
    deps,
  )
  const createMapping = defineMutationRoute(
    {
      method: 'POST',
      route: `${base}/billing-scope-mappings`,
      schema: billingMappingFieldsSchema,
      authorizeReplay: async (ctx) => {
        if (!ctx.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
        await commands.authorizeReplay(
          ctx,
          { organizationId: id(ctx.params, 'organizationId'), dataMode: ctx.body.dataMode },
          ctx.transaction,
          ctx.body.counterfactual,
        )
        for (const admissionId of ctx.body.admissionIds) {
          const a = await ctx.transaction.billingMappings.admission(
            { organizationId: id(ctx.params, 'organizationId'), dataMode: 'demo' },
            admissionId,
          )
          if (!a) throw new PlatformError('NOT_FOUND')
          await ctx.transaction.evidence.requireCurrentRights(
            { scope: 'organization', organizationId: a.organizationId, dataMode: a.dataMode },
            a.source.id,
            ['read', 'process', 'internal_report'],
            deps.clock.now(),
          )
        }
      },
      handle: async (ctx) => ({
        status: 201,
        body: await commands.save(
          ctx,
          id(ctx.params, 'organizationId'),
          ctx.body,
          undefined,
          ctx.transaction,
        ),
      }),
    },
    deps,
  )
  const reviseMapping = defineMutationRoute(
    {
      method: 'POST',
      route: `${base}/billing-scope-mappings/:mappingId/revisions`,
      schema: billingMappingFieldsSchema.extend({
        expected: z.strictObject({ revisionId: uuid, generation: z.number().int().positive() }),
      }),
      authorizeReplay: async (ctx) => {
        if (!ctx.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
        await commands.authorizeReplay(
          ctx,
          { organizationId: id(ctx.params, 'organizationId'), dataMode: ctx.body.dataMode },
          ctx.transaction,
          ctx.body.counterfactual,
        )
        const head = await ctx.transaction.billingMappings.current(
          { organizationId: id(ctx.params, 'organizationId'), dataMode: 'demo' },
          id(ctx.params, 'mappingId'),
        )
        if (!head) throw new PlatformError('NOT_FOUND')
        await ctx.transaction.billingMappings.validateCurrentSources(head.revision, 'process', ctx)
      },
      handle: async (ctx) => {
        const { expected, ...fields } = ctx.body
        return {
          status: 201,
          body: await commands.save(
            ctx,
            id(ctx.params, 'organizationId'),
            fields,
            { mappingId: id(ctx.params, 'mappingId'), ...expected },
            ctx.transaction,
          ),
        }
      },
    },
    deps,
  )
  const readMapping = defineRoute(
    {
      method: 'GET',
      route: `${base}/billing-scope-mappings/:mappingId`,
      requires: ['database', 'auth'],
      handle: async ({ request, params }) => {
        const q = query(
          request,
          z.strictObject({ dataMode: enterpriseDataModeSchema, revisionId: uuid.optional() }),
        )
        return privateResult(
          await commands.read(
            await context(),
            { organizationId: id(params, 'organizationId'), dataMode: q.dataMode },
            id(params, 'mappingId'),
            q.revisionId,
          ),
        )
      },
    },
    deps,
  )
  const comparison = defineRoute(
    {
      method: 'GET',
      route: `${base}/billing-scope-comparisons`,
      requires: ['database', 'auth'],
      handle: async ({ request, params }) => {
        const q = query(
            request,
            z.strictObject({
              dataMode: enterpriseDataModeSchema,
              mappingRevisionId: uuid,
              join: z.enum(['cost_only', 'cost_outcome_value']),
              expectedFingerprint: z
                .string()
                .regex(/^[a-f0-9]{64}$/)
                .optional(),
            }),
          ),
          c = await context(),
          scope = { organizationId: id(params, 'organizationId'), dataMode: q.dataMode }
        const mapping = await deps.unitOfWork.readSnapshot(async (tx) => {
          await tx.currentAccess.requireReadAccess({
            actor: c.actor,
            organizationId: scope.organizationId,
            action: 'enterprise.read',
            references: [
              { kind: 'organization', organizationId: scope.organizationId, dataKind: 'billing' },
            ],
          })
          const v = await tx.billingMappings.revision(scope, q.mappingRevisionId)
          if (!v) throw new PlatformError('NOT_FOUND')
          return v
        })
        return privateResult(
          await compare.execute(
            c,
            {
              ...scope,
              serviceId: mapping.serviceId,
              provider: mapping.provider,
              externalAccountId: mapping.externalAccountId,
              costKind: mapping.costKind,
              period: mapping.period,
              mappingRevisionId: mapping.id,
              join: q.join,
            },
            q.expectedFingerprint,
          ),
        )
      },
    },
    deps,
  )

  const billingLedgerMaterialize = defineMutationRoute(
    {
      method: 'POST',
      route: `${base}/billing-scope-mappings/:mappingId/ledger-materializations`,
      schema: billingLedgerMaterializeInputSchema,
      authorizeReplay: async (ctx) => {
        if (!ctx.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
        const authorized = await materialize.authorize(
          ctx,
          { organizationId: id(ctx.params, 'organizationId'), dataMode: ctx.body.dataMode },
          ctx.body,
          ctx.transaction,
        )
        if (authorized.mapping.entityId !== id(ctx.params, 'mappingId'))
          throw new PlatformError('NOT_FOUND')
      },
      handle: async (ctx) => ({
        status: 201,
        body: await materialize.execute(
          ctx,
          id(ctx.params, 'organizationId'),
          id(ctx.params, 'mappingId'),
          ctx.body,
          ctx.transaction,
        ),
        headers: { 'cache-control': 'private, no-store' },
      }),
    },
    deps,
  )
  const billingLedgerRead = defineRoute(
    {
      method: 'GET',
      route: `${base}/billing-ledger-materializations/:ledgerRevisionId`,
      requires: ['database', 'auth'],
      handle: async ({ request, params }) => {
        const q = query(request, z.strictObject({ dataMode: z.literal('demo') })),
          c = await context()
        return privateResult(
          await materialize.read(
            c,
            { organizationId: id(params, 'organizationId'), dataMode: q.dataMode },
            id(params, 'ledgerRevisionId'),
          ),
        )
      },
    },
    deps,
  )
  const materializationResponse = defineRoute(
    {
      method: 'POST',
      route: `${base}/billing-scope-mappings/:mappingId/ledger-materializations/response`,
      requires: ['database', 'auth'],
      handle: async (ctx) => {
        const response = await billingLedgerMaterialize(ctx.request, {
            params: Promise.resolve(ctx.params),
          }),
          body: unknown = await response.json()
        if (response.status < 400) {
          const shape = z.object({ revision: z.object({ id: uuid }) }).parse(body)
          await materialize.read(
            await context(),
            { organizationId: id(ctx.params, 'organizationId'), dataMode: 'demo' },
            shape.revision.id,
          )
        }
        return {
          status: response.status,
          body,
          headers: {
            ...Object.fromEntries(response.headers),
            'cache-control': 'private, no-store',
          },
        }
      },
    },
    deps,
  )
  function freshResponse(handler: import('../route').RouteHandler, kind: 'admission' | 'mapping') {
    return defineRoute(
      {
        method: 'POST',
        route: `${base}/billing-${kind}-response`,
        requires: ['database', 'auth'],
        handle: async (ctx) => {
          const response = await handler(ctx.request, { params: Promise.resolve(ctx.params) }),
            body: unknown = await response.json()
          if (response.status < 400) {
            const c = await context(),
              organizationId = id(ctx.params, 'organizationId')
            await deps.unitOfWork.readSnapshot(async (tx) => {
              await tx.currentAccess.requireReadAccess({
                actor: c.actor,
                organizationId,
                action: 'enterprise.read',
                references: [{ kind: 'organization', organizationId, dataKind: 'billing' }],
              })
              const shape = z
                .object(
                  kind === 'admission'
                    ? { admission: z.object({ id: uuid }) }
                    : { revision: z.object({ id: uuid }) },
                )
                .parse(body)
              if (kind === 'admission') {
                const parsed = z.object({ admission: z.object({ id: uuid }) }).parse(shape),
                  a = await tx.billingMappings.admission(
                    { organizationId, dataMode: 'demo' },
                    parsed.admission.id,
                  )
                if (!a) throw new PlatformError('INTEGRITY_VIOLATION')
                await tx.evidence.requireCurrentRights(
                  { scope: 'organization', organizationId, dataMode: 'demo' },
                  a.source.id,
                  ['read'],
                  deps.clock.now(),
                )
              } else {
                const parsed = z.object({ revision: z.object({ id: uuid }) }).parse(shape),
                  mapping = await tx.billingMappings.revision(
                    { organizationId, dataMode: 'demo' },
                    parsed.revision.id,
                  )
                if (!mapping) throw new PlatformError('INTEGRITY_VIOLATION')
                await tx.billingMappings.validateCurrentSources(mapping, 'read', c)
              }
            })
          }
          return {
            status: response.status,
            body,
            headers: {
              ...Object.fromEntries(response.headers),
              'cache-control': 'private, no-store',
            },
          }
        },
      },
      deps,
    )
  }
  return {
    fixtures,
    demoImport: freshResponse(demoImport, 'admission'),
    createMapping: freshResponse(createMapping, 'mapping'),
    reviseMapping: freshResponse(reviseMapping, 'mapping'),
    readMapping,
    comparison,
    billingLedgerMaterialize: materializationResponse,
    billingLedgerRead,
  }
}
