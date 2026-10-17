import 'server-only'
import { z } from 'zod'
import { ReadDecisionWorkspace } from '@/application/enterprise/use-cases/read-decision-workspace'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  enterpriseDataModeSchema,
  enterpriseUuidSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import type { EnterpriseDecisionApiDependencies } from './enterprise-decisions-api'
import { defineRoute, type RouteParams } from '../route'
import { createDecisionQualityBindingRoutes } from './enterprise-decision-quality-bindings-api'
import { projectDecisionModelCostsAtArtifact } from '@/infrastructure/enterprise/decision-analysis-engine-registry'
import { DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH } from '@/application/enterprise/decision-analysis-engine-artifact'
import { createDecisionAnalysisServices } from './enterprise-decision-analysis-jobs-api'

const uuid = enterpriseUuidSchema.transform((value) => value.toLowerCase())
const querySchema = z.strictObject({ dataMode: enterpriseDataModeSchema, evaluationRunId: uuid })
const workspaceQuerySchema = z.union([
  querySchema,
  querySchema.extend({ contractVersion: z.literal('token-supply-chain/1') }),
])
const detailSchema = querySchema.extend({ pointId: uuid })
function id(params: RouteParams, key: string) {
  const parsed = uuid.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data
}
function query<T>(request: Request, schema: z.ZodType<T>): T {
  const params = new URL(request.url).searchParams
  if (new Set(params.keys()).size !== [...params.keys()].length)
    throw new PlatformError('MALFORMED_REQUEST')
  const parsed = schema.safeParse(Object.fromEntries(params))
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data
}

export function createEnterpriseDecisionViewRoutes(
  dependencies: EnterpriseDecisionApiDependencies,
) {
  const useCase = new ReadDecisionWorkspace({
    ...dependencies,
    modelCostProjector: {
      project: (model, selection, hash) =>
        projectDecisionModelCostsAtArtifact(
          hash ?? DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
          model,
          selection,
          dependencies.hasher,
        ),
    },
  })
  const base = '/api/organizations/:organizationId/enterprise/views/decision-cases/:caseId'
  const clock = { now: () => (dependencies.requestNow?.() ?? new Date()).toISOString() }
  const requestContext = async (requestId: string) => ({
    actor: await dependencies.currentActor.current(),
    requestId,
    now: dependencies.requestNow?.() ?? new Date(),
  })
  const input = (params: RouteParams, parsed: z.infer<typeof querySchema>) => ({
    scope: { organizationId: id(params, 'organizationId'), dataMode: parsed.dataMode },
    caseId: id(params, 'caseId'),
    evaluationRunId: parsed.evaluationRunId,
  })
  return {
    ...createDecisionQualityBindingRoutes(dependencies),
    decisionWorkspaceRead: defineRoute(
      {
        method: 'GET',
        route: base,
        requires: ['database', 'auth'],
        handle: async (context) => {
          const parsed = query(context.request, workspaceQuerySchema)
          const actor = await requestContext(context.requestId)
          const selection = input(context.params, parsed)
          return {
            status: 200,
            body:
              'contractVersion' in parsed
                ? await createDecisionAnalysisServices(dependencies).readSupplyChain.execute(
                    actor,
                    selection,
                  )
                : await useCase.execute(actor, selection, clock),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      dependencies,
    ),
    decisionGraphDetailRead: defineRoute(
      {
        method: 'GET',
        route: `${base}/graphs/:graphId/details`,
        requires: ['database', 'auth'],
        handle: async (context) => {
          const parsed = query(context.request, detailSchema)
          if (typeof context.params.graphId !== 'string')
            throw new PlatformError('MALFORMED_REQUEST')
          return {
            status: 200,
            body: await useCase.detail(
              await requestContext(context.requestId),
              {
                ...input(context.params, parsed),
                graphId: context.params.graphId,
                pointId: parsed.pointId,
              },
              clock,
            ),
            headers: { 'Cache-Control': 'private, no-store' },
          }
        },
      },
      dependencies,
    ),
  }
}
