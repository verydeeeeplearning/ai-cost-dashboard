import 'server-only'
import { z } from 'zod'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import {
  EnterpriseInvestments,
  type InvestmentEdit,
} from '@/application/enterprise/use-cases/investments'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import type { EnterpriseCapabilities } from '@/application/enterprise/capabilities'
import type {
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { PlatformAction } from '@/domain/platform/access/required-permission'
import {
  enterpriseDataModeSchema,
  enterpriseUuidSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import {
  resourcePoolRevisionSchema,
  commercialContractRevisionSchema,
  portfolioRevisionSchema,
  investmentMoneySchema,
  investmentHashSchema,
  investmentCashEventSchema,
  resourceAllocationRevisionSchema,
  resourceUsageSourceSchema,
  projectBaselineMappingRevisionSchema,
} from '@/infrastructure/persistence/enterprise-investment-schema'
import {
  defineMutationRoute,
  defineRoute,
  type MutationRouteDependencies,
  type RouteParams,
  type MutationContext,
} from '../route'
export interface EnterpriseInvestmentApiDependencies extends MutationRouteDependencies<EnterpriseTransactionalPorts> {
  readonly unitOfWork: EnterpriseUnitOfWork
  readonly hasher: Hasher
  readonly ids: IdGenerator
  readonly capabilities: EnterpriseCapabilities
}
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
} as const
export const investmentResourceFieldsSchema = z
  .strictObject(resourcePoolRevisionSchema.shape)
  .omit(metadata)
export const investmentContractFieldsSchema = z
  .strictObject({
    ...commercialContractRevisionSchema.shape,
    paymentEvents: z
      .array(
        investmentCashEventSchema.omit({
          originRevision: true,
          organizationId: true,
          dataMode: true,
        }),
      )
      .max(10000),
  })
  .omit(metadata)
export const investmentPortfolioFieldsSchema = z
  .strictObject(portfolioRevisionSchema.shape)
  .omit(metadata)
const readQuery = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  revisionId: enterpriseUuidSchema.optional(),
})
const evaluationBody = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  revisionId: enterpriseUuidSchema,
})
const freezeBody = evaluationBody.extend({
  expectedGeneration: z.number().int().positive(),
  previewFingerprint: investmentHashSchema,
})
const fixedBody = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  evaluationRunId: enterpriseUuidSchema,
  fingerprint: investmentHashSchema,
})
const decisionBody = fixedBody.extend({
  disposition: z.enum(['selected', 'deferred', 'validation_requested']).optional(),
  followUpConditions: z.array(z.string().trim().min(1).max(1000)).max(100).optional(),
  reason: z.string().trim().min(1).max(2000),
  expectedCurrentDecisionId: enterpriseUuidSchema.nullable(),
})
const authorizationBody = fixedBody.extend({
  decisionRecordId: enterpriseUuidSchema,
  expectedCurrentAuthorizationId: enterpriseUuidSchema.nullable(),
  limit: investmentMoneySchema,
  reason: z.string().trim().min(1).max(2000),
  conditions: z.array(z.string().trim().min(1).max(1000)).max(100),
  budgetBasis: z.enum(['cash', 'period_cost', 'commitment']),
})
const budgetBody = z.discriminatedUnion('command', [
  z.strictObject({
    dataMode: enterpriseDataModeSchema,
    command: z.literal('reserve'),
    expectedAuthorizationId: enterpriseUuidSchema,
    allocationId: enterpriseUuidSchema,
    expectedCurrentLinkId: z.null(),
    amount: investmentMoneySchema,
  }),
  z.strictObject({
    dataMode: enterpriseDataModeSchema,
    command: z.literal('link'),
    expectedAuthorizationId: enterpriseUuidSchema,
    allocationId: enterpriseUuidSchema,
    expectedCurrentLinkId: enterpriseUuidSchema,
    baselineId: enterpriseUuidSchema,
    projectId: enterpriseUuidSchema,
    periodMappingRevisionId: enterpriseUuidSchema,
  }),
  z.strictObject({
    dataMode: enterpriseDataModeSchema,
    command: z.literal('release'),
    expectedAuthorizationId: enterpriseUuidSchema,
    allocationId: enterpriseUuidSchema,
    expectedCurrentLinkId: enterpriseUuidSchema,
  }),
])
function routeId(params: RouteParams, key: string) {
  const parsed = enterpriseUuidSchema.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data.toLowerCase()
}
function query<T>(request: Request, schema: z.ZodType<T>): T {
  const params = new URL(request.url).searchParams
  if (new Set(params.keys()).size !== [...params.keys()].length)
    throw new PlatformError('MALFORMED_REQUEST')
  const result = schema.safeParse(Object.fromEntries(params))
  if (!result.success) throw new PlatformError('MALFORMED_REQUEST')
  return result.data
}
export function createEnterpriseInvestmentRoutes(
  dependencies: EnterpriseInvestmentApiDependencies,
) {
  const commands = new EnterpriseInvestments(dependencies)
  const base = '/api/organizations/:organizationId/enterprise'
  const scope = (params: RouteParams, dataMode: EnterpriseScope['dataMode']): EnterpriseScope => ({
    organizationId: routeId(params, 'organizationId'),
    dataMode,
  })
  const requestContext = async () => ({
    actor: await dependencies.currentActor.current(),
    requestId: dependencies.requestId(),
    now: dependencies.requestNow?.() ?? new Date(),
  })
  function edits<T>(
    kind: 'resource' | 'contract' | 'portfolio',
    segment: string,
    key: string,
    schema: z.ZodType<T>,
    action: PlatformAction,
    save: (
      context: RequestContext,
      input: InvestmentEdit<T>,
      tx: EnterpriseTransactionalPorts | null,
    ) => Promise<unknown>,
  ) {
    const create = z.strictObject({ dataMode: enterpriseDataModeSchema, fields: schema })
    const revise = create.extend({
      expectedRevisionId: enterpriseUuidSchema,
      expectedGeneration: z.number().int().positive(),
    })
    const replay = async (
      context: MutationContext<
        { dataMode: EnterpriseScope['dataMode']; fields: T },
        EnterpriseTransactionalPorts
      >,
      existing: boolean,
    ) => {
      if (!context.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
      await commands.authorizeReplay(
        context,
        scope(context.params, context.body.dataMode),
        action,
        context.transaction,
        kind,
        existing ? routeId(context.params, key) : undefined,
      )
      await commands.authorizeEditFields(
        context,
        scope(context.params, context.body.dataMode),
        kind,
        context.body.fields,
        context.transaction,
      )
    }
    return {
      create: defineMutationRoute(
        {
          method: 'POST',
          route: `${base}/${segment}`,
          schema: create,
          authorizeReplay: (context) => replay(context, false),
          handle: async (context) => ({
            status: 201,
            body: investmentToJson(
              await save(
                context,
                {
                  scope: scope(context.params, context.body.dataMode),
                  fields: context.body.fields,
                },
                context.transaction,
              ),
            ),
          }),
        },
        dependencies,
      ),
      revise: defineMutationRoute(
        {
          method: 'POST',
          route: `${base}/${segment}/:${key}/revisions`,
          schema: revise,
          authorizeReplay: (context) => replay(context, true),
          handle: async (context) => ({
            status: 201,
            body: investmentToJson(
              await save(
                context,
                {
                  scope: scope(context.params, context.body.dataMode),
                  entityId: routeId(context.params, key),
                  expectedRevisionId: context.body.expectedRevisionId,
                  expectedGeneration: context.body.expectedGeneration,
                  fields: context.body.fields,
                },
                context.transaction,
              ),
            ),
          }),
        },
        dependencies,
      ),
      read: defineRoute(
        {
          method: 'GET',
          route: `${base}/${segment}/:${key}`,
          requires: ['database', 'auth'],
          handle: async (context) => {
            const parsed = query(context.request, readQuery)
            return {
              status: 200,
              body: investmentToJson(
                await commands.read(
                  { ...(await requestContext()), requestId: context.requestId },
                  {
                    scope: scope(context.params, parsed.dataMode),
                    entityId: routeId(context.params, key),
                    ...(parsed.revisionId ? { revisionId: parsed.revisionId } : {}),
                  },
                  kind,
                ),
              ),
              headers: { 'Cache-Control': 'private, no-store' },
            }
          },
        },
        dependencies,
      ),
    }
  }
  const resources = edits(
    'resource',
    'resource-pools',
    'resourceId',
    investmentResourceFieldsSchema,
    'resource.manage',
    (context, input, tx) => commands.reviseResource(context, input, tx),
  )
  const contracts = edits(
    'contract',
    'commercial-contracts',
    'contractId',
    investmentContractFieldsSchema,
    'commercial_contract.manage',
    (context, input, tx) => commands.reviseContract(context, input, tx),
  )
  const portfolios = edits(
    'portfolio',
    'portfolios',
    'portfolioId',
    investmentPortfolioFieldsSchema,
    'portfolio.write',
    (context, input, tx) => commands.revisePortfolio(context, input, tx),
  )
  const target = (params: RouteParams, body: { dataMode: EnterpriseScope['dataMode'] }) => ({
    scope: scope(params, body.dataMode),
    portfolioId: routeId(params, 'portfolioId'),
  })
  const replay = async (
    context: MutationContext<
      { dataMode: EnterpriseScope['dataMode'] },
      EnterpriseTransactionalPorts
    >,
    action: PlatformAction,
  ) => {
    if (!context.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
    await commands.authorizeReplay(
      context,
      scope(context.params, context.body.dataMode),
      action,
      context.transaction,
      'portfolio',
      routeId(context.params, 'portfolioId'),
    )
  }
  const allocationFields = z.strictObject(resourceAllocationRevisionSchema.shape).omit(metadata)
  const allocationBody = z.strictObject({
    dataMode: enterpriseDataModeSchema,
    fields: allocationFields,
  })
  const usageBody = z.strictObject({
    dataMode: enterpriseDataModeSchema,
    sourceUsageId: enterpriseUuidSchema,
  })
  const expected = {
    expectedRevisionId: enterpriseUuidSchema,
    expectedGeneration: z.number().int().positive(),
  }
  const resourceReplay = async (
    context: MutationContext<
      {
        dataMode: EnterpriseScope['dataMode']
        fields?: { poolRevisionId: string }
        sourceUsageId?: string
      },
      EnterpriseTransactionalPorts
    >,
  ) => {
    if (!context.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
    await commands.authorizeResourceReplay(
      context,
      scope(context.params, context.body.dataMode),
      context.transaction,
      {
        poolRevisionId: context.body.fields?.poolRevisionId,
        sourceUsageId: context.body.sourceUsageId,
      },
    )
  }
  const dependencyBody = evaluationBody.extend({
    selectedChoiceIds: z.array(enterpriseUuidSchema).max(1000),
  })
  const readResourceRecord = (kind: 'allocation' | 'usage') =>
    defineRoute(
      {
        method: 'GET',
        route: `${base}/${kind === 'allocation' ? 'resource-allocation-revisions' : 'resource-usage-revisions'}/:revisionId`,
        requires: ['database', 'auth'],
        handle: async (context) => {
          const parsed = query(
            context.request,
            z.strictObject({ dataMode: enterpriseDataModeSchema }),
          )
          return {
            status: 200,
            body: investmentToJson(
              await commands.readResourceRecord(
                { ...(await requestContext()), requestId: context.requestId },
                {
                  scope: scope(context.params, parsed.dataMode),
                  revisionId: routeId(context.params, 'revisionId'),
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
  const mappingFields = z.strictObject(projectBaselineMappingRevisionSchema.shape).omit(metadata)
  const mappingBody = z.strictObject({ dataMode: enterpriseDataModeSchema, fields: mappingFields })
  const mappingReplay = async (
    context: MutationContext<z.infer<typeof mappingBody>, EnterpriseTransactionalPorts>,
  ) => {
    if (!context.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
    await commands.authorizeReplay(
      context,
      scope(context.params, context.body.dataMode),
      'portfolio.approve',
      context.transaction,
      'portfolio',
    )
    await context.transaction.currentAccess.requireWriteAccess({
      actor: context.actor,
      organizationId: routeId(context.params, 'organizationId'),
      action: 'budget.approve',
    })
  }
  return {
    baselineMappingCreate: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/baseline-mappings`,
        schema: mappingBody,
        authorizeReplay: mappingReplay,
        handle: async (context) => ({
          status: 201,
          body: investmentToJson(
            await commands.reviseBaselineMapping(
              context,
              { scope: scope(context.params, context.body.dataMode), fields: context.body.fields },
              context.transaction,
            ),
          ),
        }),
      },
      dependencies,
    ),
    baselineMappingRevise: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/baseline-mappings/:mappingId/revisions`,
        schema: mappingBody.extend(expected),
        authorizeReplay: mappingReplay,
        handle: async (context) => ({
          status: 201,
          body: investmentToJson(
            await commands.reviseBaselineMapping(
              context,
              {
                scope: scope(context.params, context.body.dataMode),
                entityId: routeId(context.params, 'mappingId'),
                ...context.body,
              },
              context.transaction,
            ),
          ),
        }),
      },
      dependencies,
    ),
    baselineMappingRead: defineRoute(
      {
        method: 'GET',
        route: `${base}/baseline-mapping-revisions/:revisionId`,
        requires: ['database', 'auth'],
        handle: async (context) => {
          const parsed = query(
            context.request,
            z.strictObject({ dataMode: enterpriseDataModeSchema }),
          )
          return {
            status: 200,
            body: await commands.readBaselineMapping(
              { ...(await requestContext()), requestId: context.requestId },
              {
                scope: scope(context.params, parsed.dataMode),
                revisionId: routeId(context.params, 'revisionId'),
              },
            ),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      dependencies,
    ),
    resourceAllocationRead: readResourceRecord('allocation'),
    resourceUsageRead: readResourceRecord('usage'),
    resourceUsageSourceCreate: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/resource-usage-sources`,
        schema: z.strictObject({
          dataMode: enterpriseDataModeSchema,
          source: resourceUsageSourceSchema.omit({
            id: true,
            organizationId: true,
            dataMode: true,
          }),
        }),
        authorizeReplay: async (context) => {
          if (!context.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await commands.authorizeUsageSourceReplay(
            context,
            scope(context.params, context.body.dataMode),
            context.body.source,
            context.transaction,
          )
        },
        handle: async (context) => {
          const source = await commands.registerUsage(
            context,
            { scope: scope(context.params, context.body.dataMode), source: context.body.source },
            context.transaction,
          )
          return {
            status: 201,
            body: await commands.reviseUsage(
              context,
              { scope: scope(context.params, context.body.dataMode), sourceUsageId: source.id },
              context.transaction,
            ),
          }
        },
      },
      dependencies,
    ),
    portfolioBudgetSplit: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/portfolios/:portfolioId/budget-splits`,
        schema: z.strictObject({
          dataMode: enterpriseDataModeSchema,
          expectedAuthorizationId: enterpriseUuidSchema,
          allocationId: enterpriseUuidSchema,
          expectedCurrentLinkId: enterpriseUuidSchema,
          parts: z
            .array(
              z.strictObject({ allocationId: enterpriseUuidSchema, amount: investmentMoneySchema }),
            )
            .min(2)
            .max(100),
        }),
        authorizeReplay: async (context) => {
          await replay(context, 'portfolio.approve')
          if (!context.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await commands.authorizeBudgetReplay(
            context,
            { ...target(context.params, context.body), ...context.body, command: 'release' },
            context.transaction,
          )
        },
        handle: async (context) => ({
          status: 201,
          body: investmentToJson(
            await commands.splitBudget(
              context,
              { ...target(context.params, context.body), ...context.body },
              context.transaction,
            ),
          ),
        }),
      },
      dependencies,
    ),
    resourceAllocationCreate: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/resource-allocations`,
        schema: allocationBody,
        authorizeReplay: resourceReplay,
        handle: async (context) => ({
          status: 201,
          body: investmentToJson(
            await commands.reviseAllocation(
              context,
              { scope: scope(context.params, context.body.dataMode), fields: context.body.fields },
              context.transaction,
            ),
          ),
        }),
      },
      dependencies,
    ),
    resourceAllocationRevise: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/resource-allocations/:allocationId/revisions`,
        schema: allocationBody.extend(expected),
        authorizeReplay: resourceReplay,
        handle: async (context) => ({
          status: 201,
          body: investmentToJson(
            await commands.reviseAllocation(
              context,
              {
                scope: scope(context.params, context.body.dataMode),
                entityId: routeId(context.params, 'allocationId'),
                ...context.body,
              },
              context.transaction,
            ),
          ),
        }),
      },
      dependencies,
    ),
    resourceUsageCreate: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/resource-usages`,
        schema: usageBody,
        authorizeReplay: resourceReplay,
        handle: async (context) => ({
          status: 201,
          body: await commands.reviseUsage(
            context,
            {
              scope: scope(context.params, context.body.dataMode),
              sourceUsageId: context.body.sourceUsageId,
            },
            context.transaction,
          ),
        }),
      },
      dependencies,
    ),
    resourceUsageRevise: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/resource-usages/:usageId/revisions`,
        schema: usageBody.extend(expected),
        authorizeReplay: resourceReplay,
        handle: async (context) => ({
          status: 201,
          body: await commands.reviseUsage(
            context,
            {
              scope: scope(context.params, context.body.dataMode),
              entityId: routeId(context.params, 'usageId'),
              ...context.body,
            },
            context.transaction,
          ),
        }),
      },
      dependencies,
    ),
    portfolioDependenciesPreview: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/portfolios/:portfolioId/dependency-previews`,
        schema: dependencyBody,
        idempotencyExempt: true,
        authorizeReplay: async () => {},
        handle: async (context) => ({
          status: 200,
          body: await commands.previewDependencies(context, {
            ...target(context.params, context.body),
            ...context.body,
          }),
        }),
      },
      dependencies,
    ),
    portfolioDependenciesInclude: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/portfolios/:portfolioId/dependency-inclusions`,
        schema: dependencyBody.extend({
          previewFingerprint: investmentHashSchema,
          expectedGeneration: z.number().int().positive(),
        }),
        authorizeReplay: async (context) => {
          await replay(context, 'portfolio.write')
          if (!context.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await commands.authorizeFixedRevision(
            context,
            { ...target(context.params, context.body), revisionId: context.body.revisionId },
            context.transaction,
            'portfolio.write',
          )
        },
        handle: async (context) => ({
          status: 201,
          body: investmentToJson(
            await commands.includeDependencies(
              context,
              { ...target(context.params, context.body), ...context.body },
              context.transaction,
            ),
          ),
        }),
      },
      dependencies,
    ),
    portfolioEvaluationRead: defineRoute(
      {
        method: 'GET',
        route: `${base}/portfolios/:portfolioId/evaluations/:evaluationRunId`,
        requires: ['database', 'auth'],
        handle: async (context) => {
          const parsed = query(
            context.request,
            z.strictObject({
              dataMode: enterpriseDataModeSchema,
              fingerprint: investmentHashSchema,
            }),
          )
          return {
            status: 200,
            body: await commands.readEvaluation(
              { ...(await requestContext()), requestId: context.requestId },
              {
                ...target(context.params, parsed),
                evaluationRunId: routeId(context.params, 'evaluationRunId'),
                fingerprint: parsed.fingerprint,
              },
            ),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      dependencies,
    ),
    portfolioExport: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/portfolios/:portfolioId/evaluations/:evaluationRunId/export`,
        schema: z.strictObject({
          dataMode: enterpriseDataModeSchema,
          fingerprint: investmentHashSchema,
          format: z.literal('csv'),
        }),
        idempotencyExempt: true,
        authorizeReplay: async () => {},
        handle: async (context) => {
          const result = await commands.exportCsv(context, {
            ...target(context.params, context.body),
            evaluationRunId: routeId(context.params, 'evaluationRunId'),
            fingerprint: context.body.fingerprint,
          })
          return {
            status: 200,
            body: null,
            content: result.content,
            headers: {
              'Content-Type': 'text/csv; charset=utf-8',
              'Content-Disposition': `attachment; filename="${result.filename}"`,
              'Cache-Control': 'private, no-store',
              'X-Evaluation-Fingerprint': result.fingerprint,
            },
          }
        },
      },
      dependencies,
    ),
    resourceCreate: resources.create,
    resourceRevise: resources.revise,
    resourceRead: resources.read,
    contractCreate: contracts.create,
    contractRevise: contracts.revise,
    contractRead: contracts.read,
    portfolioCreate: portfolios.create,
    portfolioRevise: portfolios.revise,
    portfolioRead: portfolios.read,
    portfolioPreview: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/portfolios/:portfolioId/previews`,
        schema: evaluationBody,
        idempotencyExempt: true,
        authorizeReplay: async () => {},
        handle: async (context) => ({
          status: 200,
          body: await commands.preview(context, {
            ...target(context.params, context.body),
            revisionId: context.body.revisionId,
          }),
        }),
      },
      dependencies,
    ),
    portfolioFreeze: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/portfolios/:portfolioId/evaluations`,
        schema: freezeBody,
        authorizeReplay: async (context) => {
          await replay(context, 'portfolio.write')
          if (!context.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await commands.authorizeFixedRevision(
            context,
            { ...target(context.params, context.body), revisionId: context.body.revisionId },
            context.transaction,
            'portfolio.write',
          )
        },
        handle: async (context) => ({
          status: 201,
          body: await commands.freeze(
            context,
            { ...target(context.params, context.body), ...context.body },
            context.transaction,
          ),
        }),
      },
      dependencies,
    ),
    portfolioCurrentDecision: defineRoute(
      {
        method: 'GET',
        route: `${base}/portfolios/:portfolioId/current-decision`,
        requires: ['database', 'auth'],
        handle: async (context) => {
          const parsed = query(
            context.request,
            z.strictObject({ dataMode: enterpriseDataModeSchema }),
          )
          return {
            status: 200,
            body: await commands.readCurrentDecision(
              { ...(await requestContext()), requestId: context.requestId },
              target(context.params, parsed),
            ),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      dependencies,
    ),
    portfolioDecide: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/portfolios/:portfolioId/decisions`,
        schema: decisionBody,
        authorizeReplay: async (context) => {
          await replay(context, 'decision.record')
          if (!context.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await commands.authorizeFixedEvaluation(
            context,
            { ...target(context.params, context.body), ...context.body },
            context.transaction,
            'decision.record',
          )
        },
        handle: async (context) => ({
          status: 201,
          body: await commands.decide(
            context,
            { ...target(context.params, context.body), ...context.body },
            context.transaction,
          ),
        }),
      },
      dependencies,
    ),
    portfolioAuthorize: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/portfolios/:portfolioId/authorizations`,
        schema: authorizationBody,
        authorizeReplay: async (context) => {
          await replay(context, 'portfolio.approve')
          if (!context.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await commands.authorizeFixedEvaluation(
            context,
            { ...target(context.params, context.body), ...context.body },
            context.transaction,
            'portfolio.approve',
          )
        },
        handle: async (context) => ({
          status: 201,
          body: investmentToJson(
            await commands.authorize(
              context,
              { ...target(context.params, context.body), ...context.body },
              context.transaction,
            ),
          ),
        }),
      },
      dependencies,
    ),
    portfolioBudget: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/portfolios/:portfolioId/budget-links`,
        schema: budgetBody,
        authorizeReplay: async (context) => {
          await replay(context, 'portfolio.approve')
          if (!context.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await commands.authorizeBudgetReplay(
            context,
            { ...target(context.params, context.body), ...context.body },
            context.transaction,
          )
        },
        handle: async (context) => ({
          status: 201,
          body: investmentToJson(
            await commands.budget(
              context,
              { ...target(context.params, context.body), ...context.body },
              context.transaction,
            ),
          ),
        }),
      },
      dependencies,
    ),
    portfolioEvaluations: defineRoute(
      {
        method: 'GET',
        route: `${base}/portfolio-evaluations`,
        requires: ['database', 'auth'],
        handle: async (context) => {
          const parsed = query(
            context.request,
            z.strictObject({
              dataMode: enterpriseDataModeSchema,
              portfolioId: enterpriseUuidSchema.nullable().default(null),
              limit: z.coerce.number().int().min(1).max(100).default(20),
              cursor: z.string().max(2048).nullable().default(null),
            }),
          )
          return {
            status: 200,
            body: await commands.listEvaluations(
              { ...(await requestContext()), requestId: context.requestId },
              { ...parsed, scope: scope(context.params, parsed.dataMode) },
            ),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      dependencies,
    ),
  }
}
