import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertEnterpriseWriterEnabled } from '@/application/enterprise/capabilities'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { HydrateDecisionCostGraphs } from '@/application/enterprise/use-cases/hydrate-decision-cost-graphs'
import { ResolveDecisionAnalysisJob } from '@/application/enterprise/use-cases/resolve-decision-analysis-job'
import { DecisionAnalysisJobs } from '@/application/enterprise/use-cases/run-decision-analysis-job'
import { ReadDecisionAnalysisStatus } from '@/application/enterprise/use-cases/read-decision-analysis-status'
import { ReadDecisionLaborOptions } from '@/application/enterprise/use-cases/read-decision-labor-options'
import { createDecisionAnalysisConsumerRoute } from './enterprise-decision-analysis-consumer-api'
import { HydrateDecisionSensitivity } from '@/application/enterprise/use-cases/hydrate-decision-sensitivity'
import type { HydrateDecisionMultiAxisSensitivity } from '@/application/enterprise/use-cases/hydrate-decision-multi-axis-sensitivity'
import { PublishedDecisionAnalysisLaborInputs } from '@/infrastructure/enterprise/published-decision-analysis-labor-inputs'
import { PublishedDecisionAnalysisPublicInputs } from '@/infrastructure/enterprise/published-decision-analysis-public-inputs'
import { decisionAnalysisModelSelectionSchema } from '@/infrastructure/persistence/decision-analysis-model-schema'
import {
  decisionAnalysisFixedInputSchema,
  decisionAnalysisParametersSchema,
  decisionAxisPolicyPinSchema,
  parseDecisionAnalysisJobResult,
} from '@/infrastructure/persistence/decision-analysis-job-schema'
import {
  enterpriseDataModeSchema,
  enterpriseUuidSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import type { EnterpriseDecisionApiDependencies } from './enterprise-decisions-api'
import { defineMutationRoute, defineRoute, type RouteParams } from '../route'
import { ResolveSupplyChainAnalysisJob } from '@/application/enterprise/use-cases/resolve-supply-chain-analysis-job'
import { FreezeSupplyChainEvaluation } from '@/application/enterprise/use-cases/freeze-supply-chain-evaluation'
import { ReadSupplyChainEvaluation } from '@/application/enterprise/use-cases/read-supply-chain-evaluation'
import { SUPPLY_CHAIN_ENGINE_ARTIFACT_HASH } from '@/application/enterprise/supply-chain-engine-artifact'

const uuid = enterpriseUuidSchema.transform((v) => v.toLowerCase())
const modeSchema = z.strictObject({ dataMode: enterpriseDataModeSchema })
const enqueueSchema = modeSchema.extend({
  expectedCaseRevisionId: uuid,
  evaluationRunId: uuid,
  evaluationFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  comparisonEvaluationRunId: uuid.optional(),
  analysisKind: z.enum(['cost_graphs', 'sensitivity']),
  parameters: decisionAnalysisParametersSchema,
  axisPolicyPin: decisionAxisPolicyPinSchema.optional(),
})
const modelSchema = decisionAnalysisModelSelectionSchema
  .omit({ scope: true, caseId: true })
  .extend({ dataMode: enterpriseDataModeSchema })
function id(params: RouteParams, key: string) {
  const parsed = uuid.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data
}
function query<T>(request: Request, schema: z.ZodType<T>): T {
  const params = new URL(request.url).searchParams
  if (new Set(params.keys()).size !== [...params.keys()].length)
    throw new PlatformError('MALFORMED_REQUEST')
  const result = schema.safeParse(Object.fromEntries(params))
  if (!result.success) throw new PlatformError('MALFORMED_REQUEST')
  return result.data
}
export function createDecisionAnalysisServices(
  deps: EnterpriseDecisionApiDependencies,
  extensions?: { readonly multiAxis?: HydrateDecisionMultiAxisSensitivity },
) {
  const decisions = new EnterpriseDecisions(deps)
  const sensitivity = new HydrateDecisionSensitivity({
    ...deps,
    decisions,
    publicReferences: new PublishedDecisionAnalysisPublicInputs(deps.unitOfWork),
    publicLaborReferences: new PublishedDecisionAnalysisLaborInputs(deps.unitOfWork),
  })
  const resolver = new ResolveDecisionAnalysisJob({
    multiAxis: extensions?.multiAxis,
    decisions,
    costGraphs: new HydrateDecisionCostGraphs({
      ...deps,
      workflowReader: decisions,
      publicReferences: new PublishedDecisionAnalysisPublicInputs(deps.unitOfWork),
      modelReferences: sensitivity,
    }),
    sensitivity,
    supplyChain: new ResolveSupplyChainAnalysisJob({
      ...deps,
      decisions,
      engineArtifactHash: SUPPLY_CHAIN_ENGINE_ARTIFACT_HASH,
      ...(deps.supplyChainHydrator ? { hydrator: deps.supplyChainHydrator } : {}),
    }),
  })
  const jobs = new DecisionAnalysisJobs({
    ...deps,
    resolver,
    executor: resolver,
    clock: { now: () => (deps.requestNow?.() ?? new Date()).toISOString() },
    codec: {
      parseInput: (v: unknown) => decisionAnalysisFixedInputSchema.parse(v),
      parseResult: parseDecisionAnalysisJobResult,
    },
  })
  const status = new ReadDecisionAnalysisStatus({ ...deps, decisions, jobs, sensitivity })
  return {
    decisions,
    sensitivity,
    jobs,
    status,
    resolver,
    freezeSupplyChain: new FreezeSupplyChainEvaluation({ ...deps, jobs, resolver }),
    readSupplyChain: new ReadSupplyChainEvaluation({
      ...deps,
      resolver: {
        requireAccess: (context, fixed, tx, purpose) => {
          if (fixed.analysisKind !== 'supply_chain_comparison')
            throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
          // 저장 문서를 strict repository에서 읽은 뒤에만 당시 핀의 현재 권리를 검사합니다.
          return new ResolveSupplyChainAnalysisJob({
            ...deps,
            decisions,
            engineArtifactHash: fixed.engineArtifactHash,
            ...(deps.supplyChainHydrator ? { hydrator: deps.supplyChainHydrator } : {}),
          }).requireStoredEvaluationAccess(context, fixed, tx, purpose)
        },
      },
    }),
  }
}
export function createDecisionAnalysisJobRoutes(
  deps: EnterpriseDecisionApiDependencies,
  extensions?: { readonly multiAxis?: HydrateDecisionMultiAxisSensitivity },
) {
  const { decisions, sensitivity, jobs, status } = createDecisionAnalysisServices(deps, extensions)
  const headers = { 'Cache-Control': 'private, no-store', 'Retry-After': '2' }
  const base = '/api/organizations/:organizationId/enterprise'
  const scope = (params: RouteParams, dataMode: 'demo' | 'customer') => ({
    organizationId: id(params, 'organizationId'),
    dataMode,
  })
  const context = async (requestId: string) => ({
    actor: await deps.currentActor.current(),
    requestId,
    now: deps.requestNow?.() ?? new Date(),
  })
  return {
    analysisModelOptions: defineRoute(
      {
        method: 'GET',
        route: `${base}/decision-cases/:caseId/analysis-models`,
        requires: ['database', 'auth'],
        handle: async (ctx) => {
          const parsed = query(ctx.request, modeSchema.extend({ evaluationRunId: uuid }))
          return {
            status: 200,
            headers,
            body: await new ReadDecisionLaborOptions({
              ...deps,
              decisions,
              hydrator: sensitivity,
            }).execute(await context(ctx.requestId), {
              scope: scope(ctx.params, parsed.dataMode),
              caseId: id(ctx.params, 'caseId'),
              evaluationRunId: parsed.evaluationRunId,
            }),
          }
        },
      },
      deps,
    ),
    analysisJobsTick: createDecisionAnalysisConsumerRoute({ ...deps, jobs }),
    analysisModelFix: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/decision-cases/:caseId/analysis-models`,
        schema: modelSchema,
        maxBodyBytes: 16000,
        authorizeReplay: async (ctx) => {
          assertEnterpriseWriterEnabled(deps.capabilities, 'decision_evaluations')
          if (!ctx.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          const { dataMode, ...input } = ctx.body
          await sensitivity.authorizeReplay(
            ctx,
            { ...input, scope: scope(ctx.params, dataMode), caseId: id(ctx.params, 'caseId') },
            ctx.transaction,
          )
        },
        handle: async (ctx) => {
          assertEnterpriseWriterEnabled(deps.capabilities, 'decision_evaluations')
          if (!ctx.transaction) throw new PlatformError('INTEGRITY_VIOLATION')
          const { dataMode, ...input } = ctx.body
          const fixed = await sensitivity.fix(
            ctx,
            { ...input, scope: scope(ctx.params, dataMode), caseId: id(ctx.params, 'caseId') },
            ctx.transaction,
          )
          return {
            status: 201,
            headers,
            body: {
              id: fixed.id,
              sourceManifestHash: fixed.sourceManifestHash,
              evaluationRunId: fixed.selection.evaluationRunId,
            },
          }
        },
      },
      deps,
    ),
    analysisJobsEnqueue: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/decision-cases/:caseId/analysis-jobs`,
        schema: enqueueSchema,
        maxBodyBytes: 16000,
        idempotencyExempt: true,
        authorizeReplay: async () => {},
        handle: async (ctx) => {
          assertEnterpriseWriterEnabled(deps.capabilities, 'decision_evaluations')
          const command = uuid.safeParse(ctx.idempotencyKey)
          if (!command.success) throw new PlatformError('IDEMPOTENCY_KEY_REQUIRED')
          const { dataMode, ...input } = ctx.body
          const saved = await jobs.enqueue(ctx, {
            ...input,
            scope: scope(ctx.params, dataMode),
            caseId: id(ctx.params, 'caseId'),
            commandId: command.data,
          })
          return { status: 202, headers, body: saved.job }
        },
      },
      deps,
    ),
    analysisJobsRun: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/analysis-jobs/:jobId/run`,
        schema: modeSchema,
        maxBodyBytes: 2000,
        idempotencyExempt: true,
        authorizeReplay: async () => {},
        handle: async (ctx) => {
          assertEnterpriseWriterEnabled(deps.capabilities, 'decision_evaluations')
          const value = await jobs.run(
            ctx,
            scope(ctx.params, ctx.body.dataMode),
            id(ctx.params, 'jobId'),
            deps.ids.next(),
          )
          return {
            status: ['queued', 'running'].includes(value.state) ? 202 : 200,
            body: value,
            headers,
          }
        },
      },
      deps,
    ),
    analysisJobsCancel: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/analysis-jobs/:jobId/cancel`,
        schema: modeSchema,
        maxBodyBytes: 2000,
        idempotencyExempt: true,
        authorizeReplay: async () => {},
        handle: async (ctx) => {
          assertEnterpriseWriterEnabled(deps.capabilities, 'decision_evaluations')
          return {
            status: 200,
            body: await jobs.cancel(
              ctx,
              scope(ctx.params, ctx.body.dataMode),
              id(ctx.params, 'jobId'),
            ),
            headers,
          }
        },
      },
      deps,
    ),
    analysisJobsRead: defineRoute(
      {
        method: 'GET',
        route: `${base}/analysis-jobs/:jobId`,
        requires: ['database', 'auth'],
        handle: async (ctx) => ({
          status: 200,
          headers,
          body: await jobs.read(
            await context(ctx.requestId),
            scope(ctx.params, query(ctx.request, modeSchema).dataMode),
            id(ctx.params, 'jobId'),
          ),
        }),
      },
      deps,
    ),
    analysisJobsStatus: defineRoute(
      {
        method: 'GET',
        route: `${base}/decision-cases/:caseId/analysis-jobs`,
        requires: ['database', 'auth'],
        handle: async (ctx) => {
          const parsed = query(ctx.request, modeSchema.extend({ evaluationRunId: uuid }))
          return {
            status: 200,
            headers,
            body: await status.execute(await context(ctx.requestId), {
              scope: scope(ctx.params, parsed.dataMode),
              caseId: id(ctx.params, 'caseId'),
              evaluationRunId: parsed.evaluationRunId,
            }),
          }
        },
      },
      deps,
    ),
  }
}
