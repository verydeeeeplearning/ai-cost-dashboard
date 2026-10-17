import 'server-only'
import { z } from 'zod'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { EnterpriseCapabilities } from '@/application/enterprise/capabilities'
import type { EnterprisePublicObservationReader } from '@/application/enterprise/ports/public-evidence-observation-reader'
import type { SupplyChainComparisonHydrator } from '@/application/enterprise/ports/supply-chain-comparison-hydrator'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import type {
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { DecisionCaseFieldsDto } from '@/application/enterprise/dtos/decisions'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import {
  enterpriseCostValueSchema,
  enterpriseDataModeSchema,
  enterpriseDecimalSchema,
  enterpriseEvidenceRefSchema,
  enterprisePeriodSchema,
  enterpriseQuantitySchema,
  enterpriseUuidSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import {
  decisionCaseRevisionSchema,
  alternativeRevisionSchema,
} from '@/infrastructure/persistence/decision-case-schema'
import {
  defineMutationRoute,
  defineRoute,
  type MutationContext,
  type MutationRouteDependencies,
  type RouteParams,
} from '../route'

export interface EnterpriseDecisionApiDependencies extends MutationRouteDependencies<EnterpriseTransactionalPorts> {
  readonly unitOfWork: EnterpriseUnitOfWork
  readonly hasher: Hasher
  readonly ids: IdGenerator
  readonly capabilities: EnterpriseCapabilities
  readonly publicObservations?: EnterprisePublicObservationReader
  readonly supplyChainHydrator?: SupplyChainComparisonHydrator
}
const target = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('service'),
    serviceId: enterpriseUuidSchema,
    serviceRevisionId: enterpriseUuidSchema,
  }),
  z.strictObject({
    type: z.literal('resource'),
    resourceId: enterpriseUuidSchema,
    resourceRevisionId: enterpriseUuidSchema,
  }),
  z.strictObject({
    type: z.literal('contract'),
    contractId: enterpriseUuidSchema,
    contractRevisionId: enterpriseUuidSchema,
  }),
  z.strictObject({
    type: z.literal('portfolio'),
    portfolioId: enterpriseUuidSchema,
    portfolioRevisionId: enterpriseUuidSchema,
  }),
])
const workflowBody = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  expectedCaseRevisionId: enterpriseUuidSchema,
  tcaEvaluations: z
    .array(
      z.strictObject({
        alternativeRevisionId: enterpriseUuidSchema,
        runId: enterpriseUuidSchema,
        fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
      }),
    )
    .max(100),
})
const execution = z.strictObject({
  kind: z.literal('calculation_run'),
  calculationRunId: enterpriseUuidSchema,
  scenarioRevisionId: enterpriseUuidSchema,
  resultHash: z.string().regex(/^[a-f0-9]{64}$/),
})
const outcome = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('calculated'),
    quantity: enterpriseQuantitySchema,
    definitionRevisionId: enterpriseUuidSchema,
    cohortComplete: z.boolean(),
    measurementKind: z.enum(['joint_quality_slo', 'completion', 'draft_acceptance']),
  }),
  z.strictObject({
    status: z.enum(['unknown', 'not_applicable']),
    reasonCode: z.string().regex(/^[A-Z][A-Z0-9_]{0,99}$/),
  }),
])
const key = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/)
const line = z.strictObject({
  economicEventKey: key,
  sourceLineKey: z.string().min(1).max(200),
  recognitionBasis: z.enum(['cash', 'period_cost', 'commitment', 'incremental', 'avoidable']),
  period: enterprisePeriodSchema,
  inclusion: z.enum(['included', 'excluded', 'unknown']),
  exclusionReason: z.string().max(200).nullable(),
  includedInEconomicEventKey: key.nullable(),
  cost: enterpriseCostValueSchema,
})
const candidate = z.strictObject({
  key,
  alternativeId: enterpriseUuidSchema.optional(),
  name: z.string().min(1).max(100),
  changeType: alternativeRevisionSchema.shape.changeType,
  period: enterprisePeriodSchema,
  costCoverage: alternativeRevisionSchema.shape.costCoverage,
  missingCostFields: z.array(z.string().min(1).max(200)).max(1000),
  qualityRatio: enterpriseDecimalSchema.nullable(),
  responseTime: alternativeRevisionSchema.shape.responseTime,
  outcome,
  components: z
    .array(
      z.strictObject({
        target: target.nullable(),
        execution: execution.nullable(),
        period: enterprisePeriodSchema,
        humanMinutes: enterpriseDecimalSchema.nullable(),
        costLines: z.array(line).max(10000),
      }),
    )
    .max(1000),
  assumptions: alternativeRevisionSchema.shape.assumptions,
  evidence: z.array(enterpriseEvidenceRefSchema).max(1000),
})
const fields = {
  name: decisionCaseRevisionSchema.shape.name,
  purpose: decisionCaseRevisionSchema.shape.purpose,
  decisionType: decisionCaseRevisionSchema.shape.decisionType,
  ownerRole: decisionCaseRevisionSchema.shape.ownerRole,
  targets: z.array(target).min(1).max(1000),
  period: enterprisePeriodSchema,
  currency: decisionCaseRevisionSchema.shape.currency,
  costBasis: decisionCaseRevisionSchema.shape.costBasis,
  outcomeDefinitionRevisionId: enterpriseUuidSchema.nullable(),
  requirementRevisionId: enterpriseUuidSchema.nullable(),
  costBoundaryRevisionId: enterpriseUuidSchema.nullable(),
  deadline: decisionCaseRevisionSchema.shape.deadline,
  reviewPolicyRevisionId: enterpriseUuidSchema.nullable(),
  constraints: decisionCaseRevisionSchema.shape.constraints,
  baselineKey: key.nullable(),
  candidates: z.array(candidate).max(1000),
}
const createBody = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  ...fields,
}) satisfies z.ZodType<DecisionCaseFieldsDto & { dataMode: 'demo' | 'customer' }>
const reviseBody = createBody.extend({
  expectedRevisionId: enterpriseUuidSchema,
  expectedGeneration: z.number().int().positive(),
})
const previewBody = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  expectedCaseRevisionId: enterpriseUuidSchema,
})
const freezeBody = previewBody.extend({ previewFingerprint: z.string().regex(/^[a-f0-9]{64}$/) })
const recordBody = previewBody.extend({
  evaluationRunId: enterpriseUuidSchema,
  expectedCurrentDecisionRecordId: enterpriseUuidSchema.nullable(),
  selectionType: z.enum(['select', 'defer', 'reject']),
  selectedAlternativeRevisionId: enterpriseUuidSchema.nullable(),
  reason: z.string().min(1).max(2000),
  conditions: z.array(z.string().min(1).max(1000)).max(1000),
})
export const decisionRecordBodySchema = z.union([
  recordBody,
  recordBody.extend({ contractVersion: z.literal('token-supply-chain/1') }),
])
const readQuery = z.strictObject({
  dataMode: enterpriseDataModeSchema,
  revisionId: enterpriseUuidSchema.optional(),
})
const modeQuery = z.strictObject({ dataMode: enterpriseDataModeSchema })
const listQuery = modeQuery.extend({
  limit: z.coerce.number().int().min(1).max(99).default(20),
  cursor: z.string().max(2048).optional(),
})
const cursorSchema = z.strictObject({
  version: z.literal(1),
  organizationId: enterpriseUuidSchema,
  dataMode: enterpriseDataModeSchema,
  order: z.literal('cases:updatedAt-desc:id-desc:all'),
  after: z.strictObject({ updatedAt: z.iso.datetime(), id: enterpriseUuidSchema }),
})
function id(params: RouteParams, name: string) {
  const result = enterpriseUuidSchema.safeParse(params[name])
  if (!result.success) throw new PlatformError('MALFORMED_REQUEST')
  return result.data.toLowerCase()
}
function query<T>(request: Request, schema: z.ZodType<T>): T {
  const params = new URL(request.url).searchParams
  if (new Set(params.keys()).size !== [...params.keys()].length)
    throw new PlatformError('MALFORMED_REQUEST')
  const result = schema.safeParse(Object.fromEntries(params))
  if (!result.success) throw new PlatformError('MALFORMED_REQUEST')
  return result.data
}
function cursor(value: string | undefined, scope: EnterpriseScope) {
  if (value === undefined) return undefined
  try {
    if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('cursor')
    const result = cursorSchema.parse(JSON.parse(Buffer.from(value, 'base64url').toString('utf8')))
    if (result.organizationId !== scope.organizationId || result.dataMode !== scope.dataMode)
      throw new Error('scope')
    return result.after
  } catch {
    throw new PlatformError('MALFORMED_REQUEST')
  }
}

export function createEnterpriseDecisionRoutes(dependencies: EnterpriseDecisionApiDependencies) {
  const decisions = new EnterpriseDecisions(dependencies)
  const base = '/api/organizations/:organizationId/enterprise/decision-cases'
  const scope = (params: RouteParams, dataMode: 'demo' | 'customer'): EnterpriseScope => ({
    organizationId: id(params, 'organizationId'),
    dataMode,
  })
  const authorize = async (
    context: MutationContext<
      {
        dataMode: 'demo' | 'customer'
        expectedRevisionId?: string
        expectedCaseRevisionId?: string
        expectedCurrentDecisionRecordId?: string | null
        evaluationRunId?: string
        contractVersion?: 'token-supply-chain/1'
      },
      EnterpriseTransactionalPorts
    >,
    command: 'create' | 'revise' | 'preview' | 'freeze' | 'record',
  ) => {
    if (!context.transaction || !context.idempotencyKey)
      throw new PlatformError('INTEGRITY_VIOLATION')
    await decisions.authorizeReplay(
      context,
      {
        scope: scope(context.params, context.body.dataMode),
        command,
        ...(context.body.contractVersion === undefined
          ? {}
          : { evaluationContractVersion: context.body.contractVersion }),
        ...(context.body.evaluationRunId === undefined
          ? {}
          : { evaluationRunId: context.body.evaluationRunId }),
        logicalCommandId: context.idempotencyKey,
        ...(command === 'create' ? {} : { caseId: id(context.params, 'caseId') }),
        ...(context.body.expectedRevisionId === undefined &&
        context.body.expectedCaseRevisionId === undefined
          ? {}
          : {
              revisionId: context.body.expectedRevisionId ?? context.body.expectedCaseRevisionId!,
            }),
        ...(context.body.expectedCurrentDecisionRecordId === undefined
          ? {}
          : { previousRecordId: context.body.expectedCurrentDecisionRecordId }),
      },
      context.transaction,
    )
  }
  const requestContext = async (context: { requestId: string }) => ({
    actor: await dependencies.currentActor.current(),
    requestId: context.requestId,
    now: dependencies.requestNow?.() ?? new Date(),
  })
  const privateHeaders = { 'Cache-Control': 'private, no-store' }
  const clock = { now: () => (dependencies.requestNow?.() ?? new Date()).toISOString() }
  return {
    casesCreate: defineMutationRoute(
      {
        method: 'POST',
        route: base,
        schema: createBody,
        maxBodyBytes: 2_000_000,
        authorizeReplay: (context) => authorize(context, 'create'),
        handle: async (context) => {
          const { dataMode, ...fields } = context.body
          return {
            status: 201,
            body: await decisions.create(
              context,
              {
                scope: scope(context.params, dataMode),
                fields,
                logicalCommandId: context.idempotencyKey!,
              },
              context.transaction,
            ),
            headers: privateHeaders,
          }
        },
      },
      dependencies,
    ),
    caseRevise: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/:caseId/revisions`,
        schema: reviseBody,
        maxBodyBytes: 2_000_000,
        authorizeReplay: (context) => authorize(context, 'revise'),
        handle: async (context) => {
          const { dataMode, expectedRevisionId, expectedGeneration, ...fields } = context.body
          return {
            status: 201,
            body: await decisions.revise(
              context,
              {
                scope: scope(context.params, dataMode),
                caseId: id(context.params, 'caseId'),
                expectedRevisionId,
                expectedGeneration,
                fields,
                logicalCommandId: context.idempotencyKey!,
              },
              context.transaction,
            ),
            headers: privateHeaders,
          }
        },
      },
      dependencies,
    ),
    caseRead: defineRoute(
      {
        method: 'GET',
        route: `${base}/:caseId`,
        requires: ['database', 'auth'],
        handle: async (context) => {
          const parsed = query(context.request, readQuery)
          return {
            status: 200,
            body: await decisions.read(await requestContext(context), {
              scope: scope(context.params, parsed.dataMode),
              caseId: id(context.params, 'caseId'),
              ...(parsed.revisionId === undefined ? {} : { revisionId: parsed.revisionId }),
            }),
            headers: privateHeaders,
          }
        },
      },
      dependencies,
    ),
    casesList: defineRoute(
      {
        method: 'GET',
        route: base,
        requires: ['database', 'auth'],
        handle: async (context) => {
          const parsed = query(context.request, listQuery)
          const selectedScope = scope(context.params, parsed.dataMode)
          const after = cursor(parsed.cursor, selectedScope)
          const views = await decisions.list(await requestContext(context), {
            scope: selectedScope,
            limit: parsed.limit + 1,
            ...(after === undefined ? {} : { after }),
          })
          const items = views.slice(0, parsed.limit)
          const last = items.at(-1)?.decisionCase
          return {
            status: 200,
            body: {
              items,
              nextCursor:
                views.length > parsed.limit && last
                  ? Buffer.from(
                      JSON.stringify({
                        version: 1,
                        ...selectedScope,
                        order: 'cases:updatedAt-desc:id-desc:all',
                        after: { updatedAt: last.updatedAt, id: last.id },
                      }),
                    ).toString('base64url')
                  : null,
            },
            headers: privateHeaders,
          }
        },
      },
      dependencies,
    ),
    decisionWorkflowPreview: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/:caseId/evaluations/workflow-preview`,
        schema: workflowBody,
        maxBodyBytes: 64_000,
        idempotencyExempt: true,
        authorizeReplay: async () => {},
        handle: async (context) => ({
          status: 200,
          body: await decisions.previewWorkflow(
            context,
            {
              ...context.body,
              scope: scope(context.params, context.body.dataMode),
              caseId: id(context.params, 'caseId'),
            },
            clock,
          ),
          headers: privateHeaders,
        }),
      },
      dependencies,
    ),
    decisionWorkflowFreeze: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/:caseId/evaluations/workflow`,
        schema: workflowBody.extend({ previewFingerprint: z.string().regex(/^[a-f0-9]{64}$/) }),
        maxBodyBytes: 64_000,
        authorizeReplay: async (context) => {
          if (!context.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          await decisions.authorizeWorkflowReplay(
            context,
            {
              ...context.body,
              scope: scope(context.params, context.body.dataMode),
              caseId: id(context.params, 'caseId'),
            },
            clock,
            context.transaction,
          )
        },
        handle: async (context) => ({
          status: 201,
          body: await decisions.freezeWorkflow(
            context,
            {
              ...context.body,
              scope: scope(context.params, context.body.dataMode),
              caseId: id(context.params, 'caseId'),
              logicalCommandId: context.idempotencyKey!,
            },
            clock,
            context.transaction,
          ),
          headers: privateHeaders,
        }),
      },
      dependencies,
    ),
    decisionWorkflowEvaluationRead: defineRoute(
      {
        method: 'GET',
        route: `${base}/:caseId/evaluations/workflow/:evaluationRunId`,
        requires: ['database', 'auth'],
        handle: async (context) => {
          const parsed = query(context.request, modeQuery)
          return {
            status: 200,
            body: await decisions.readWorkflowEvaluation(
              await requestContext(context),
              {
                scope: scope(context.params, parsed.dataMode),
                caseId: id(context.params, 'caseId'),
                evaluationRunId: id(context.params, 'evaluationRunId'),
              },
              clock,
            ),
            headers: privateHeaders,
          }
        },
      },
      dependencies,
    ),
    decisionPreview: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/:caseId/evaluations/preview`,
        schema: previewBody,
        authorizeReplay: (context) => authorize(context, 'preview'),
        handle: async (context) => ({
          status: 200,
          body: await decisions.preview(
            context,
            {
              scope: scope(context.params, context.body.dataMode),
              caseId: id(context.params, 'caseId'),
              expectedCaseRevisionId: context.body.expectedCaseRevisionId,
            },
            context.transaction,
          ),
          headers: privateHeaders,
        }),
      },
      dependencies,
    ),
    decisionFreeze: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/:caseId/evaluations`,
        schema: freezeBody,
        authorizeReplay: (context) => authorize(context, 'freeze'),
        handle: async (context) => ({
          status: 201,
          body: await decisions.freeze(
            context,
            {
              scope: scope(context.params, context.body.dataMode),
              caseId: id(context.params, 'caseId'),
              expectedCaseRevisionId: context.body.expectedCaseRevisionId,
              previewFingerprint: context.body.previewFingerprint,
              logicalCommandId: context.idempotencyKey!,
            },
            context.transaction,
          ),
          headers: privateHeaders,
        }),
      },
      dependencies,
    ),
    decisionEvaluationRead: defineRoute(
      {
        method: 'GET',
        route: `${base}/:caseId/evaluations/:evaluationRunId`,
        requires: ['database', 'auth'],
        handle: async (context) => {
          const parsed = query(context.request, modeQuery)
          return {
            status: 200,
            body: await decisions.readEvaluation(await requestContext(context), {
              scope: scope(context.params, parsed.dataMode),
              caseId: id(context.params, 'caseId'),
              evaluationRunId: id(context.params, 'evaluationRunId'),
            }),
            headers: privateHeaders,
          }
        },
      },
      dependencies,
    ),
    decisionRecord: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/:caseId/decisions`,
        schema: decisionRecordBodySchema,
        authorizeReplay: (context) => authorize(context, 'record'),
        handle: async (context) => {
          const { dataMode, ...fields } = context.body
          const { contractVersion, ...recordFields } = fields as typeof fields & {
            contractVersion?: 'token-supply-chain/1'
          }
          return {
            status: 201,
            body: await decisions.record(
              context,
              {
                scope: scope(context.params, dataMode),
                caseId: id(context.params, 'caseId'),
                logicalCommandId: context.idempotencyKey!,
                ...recordFields,
                ...(contractVersion === undefined
                  ? {}
                  : { evaluationContractVersion: contractVersion }),
              },
              context.transaction,
            ),
            headers: privateHeaders,
          }
        },
      },
      dependencies,
    ),
    decisionRecordRead: defineRoute(
      {
        method: 'GET',
        route: `${base}/:caseId/decisions/:recordId`,
        requires: ['database', 'auth'],
        handle: async (context) => {
          const parsed = query(context.request, modeQuery)
          return {
            status: 200,
            body: await decisions.readRecord(await requestContext(context), {
              scope: scope(context.params, parsed.dataMode),
              caseId: id(context.params, 'caseId'),
              recordId: id(context.params, 'recordId'),
            }),
            headers: privateHeaders,
          }
        },
      },
      dependencies,
    ),
  }
}
