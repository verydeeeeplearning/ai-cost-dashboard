import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { HydrateDecisionSensitivity } from '@/application/enterprise/use-cases/hydrate-decision-sensitivity'
import { MaterializeDecisionModelCosts } from '@/application/enterprise/use-cases/materialize-decision-model-costs'
import { MaterializeDecisionModelWorkflow } from '@/application/enterprise/use-cases/materialize-decision-model-workflow'
import { ReadDecisionModelCostPreview } from '@/application/enterprise/use-cases/read-decision-model-cost-preview'
import type { AutomaticDecisionWorkflowDependencies } from '@/application/enterprise/use-cases/automatic-decision-workflow'
import { DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH } from '@/application/enterprise/decision-analysis-engine-artifact'
import { PublishedDecisionAnalysisLaborInputs } from '@/infrastructure/enterprise/published-decision-analysis-labor-inputs'
import { PublishedDecisionAnalysisPublicInputs } from '@/infrastructure/enterprise/published-decision-analysis-public-inputs'
import { projectDecisionModelCostsAtArtifact } from '@/infrastructure/enterprise/decision-analysis-engine-registry'
import { decisionModelCostMaterializationInputSchema } from '@/infrastructure/persistence/decision-model-cost-materialization-input-schema'
import {
  enterpriseDataModeSchema,
  enterpriseUuidSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import type { EnterpriseDecisionApiDependencies } from './enterprise-decisions-api'
import { defineMutationRoute, defineRoute, type RouteParams } from '../route'

const uuid = enterpriseUuidSchema.transform((value) => value.toLowerCase())
const querySchema = z.strictObject({ dataMode: enterpriseDataModeSchema, evaluationRunId: uuid })
const bodySchema = querySchema.extend({
  expectedCaseRevisionId: uuid,
  ...decisionModelCostMaterializationInputSchema.pick({
    modelSourceManifestHash: true,
    expectedProjectionHash: true,
  }).shape,
})
function id(params: RouteParams, key: string) {
  const parsed = uuid.safeParse(params[key])
  if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
  return parsed.data
}
export function createDecisionModelCostRoutes(
  deps: EnterpriseDecisionApiDependencies &
    Pick<AutomaticDecisionWorkflowDependencies, 'createDefaultScenario'>,
) {
  const decisions = new EnterpriseDecisions(deps)
  const hydrator = new HydrateDecisionSensitivity({
    ...deps,
    decisions,
    publicReferences: new PublishedDecisionAnalysisPublicInputs(deps.unitOfWork),
    publicLaborReferences: new PublishedDecisionAnalysisLaborInputs(deps.unitOfWork),
  })
  const writer = new MaterializeDecisionModelCosts({
    ...deps,
    hydrator,
    projector: {
      project: (model, selection, hash) =>
        projectDecisionModelCostsAtArtifact(
          hash ?? DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
          model,
          selection,
          deps.hasher,
        ),
    },
  })
  const reader = new ReadDecisionModelCostPreview({
    ...deps,
    decisions,
    writer,
    hydrator,
    canCreateScenario: Boolean(deps.createDefaultScenario),
    projector: {
      project: (model, selection, hash) =>
        projectDecisionModelCostsAtArtifact(
          hash ?? DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
          model,
          selection,
          deps.hasher,
        ),
    },
  })
  const workflow = () => {
    if (!deps.createDefaultScenario) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    return new MaterializeDecisionModelWorkflow({
      ...deps,
      writer,
      createDefaultScenario: deps.createDefaultScenario,
    })
  }
  const clock = { now: () => (deps.requestNow?.() ?? new Date()).toISOString() }
  const base = '/api/organizations/:organizationId/enterprise/decision-cases/:caseId'
  const headers = { 'Cache-Control': 'private, no-store' }
  const input = (params: RouteParams, body: z.infer<typeof bodySchema>, key: string) => {
    const { dataMode, ...values } = body
    return {
      ...values,
      scope: { organizationId: id(params, 'organizationId'), dataMode },
      caseId: id(params, 'caseId'),
      logicalCommandId: key,
      projectionSelection: {
        recognitionBasis: 'period_cost' as const,
        fixedCostClassifications: [],
      },
    }
  }
  return {
    modelCostsPreview: defineRoute(
      {
        method: 'GET',
        route: `${base}/model-costs`,
        requires: ['database', 'auth'],
        handle: async (ctx) => {
          const params = new URL(ctx.request.url).searchParams
          if (new Set(params.keys()).size !== [...params.keys()].length)
            throw new PlatformError('MALFORMED_REQUEST')
          const parsed = querySchema.safeParse(Object.fromEntries(params))
          if (!parsed.success) throw new PlatformError('MALFORMED_REQUEST')
          const context = {
            actor: await deps.currentActor.current(),
            requestId: ctx.requestId,
            now: deps.requestNow?.() ?? new Date(),
          }
          return {
            status: 200,
            headers,
            body: await reader.execute(
              context,
              {
                scope: {
                  organizationId: id(ctx.params, 'organizationId'),
                  dataMode: parsed.data.dataMode,
                },
                caseId: id(ctx.params, 'caseId'),
                evaluationRunId: parsed.data.evaluationRunId,
              },
              clock,
            ),
          }
        },
      },
      deps,
    ),
    modelWorkflowFreeze: defineMutationRoute(
      {
        method: 'POST',
        route: `${base}/evaluations/workflow/model-costs`,
        schema: bodySchema,
        maxBodyBytes: 4000,
        authorizeReplay: async (ctx) => {
          if (!ctx.transaction || !ctx.idempotencyKey)
            throw new PlatformError('INTEGRITY_VIOLATION')
          await workflow().authorizeReplay(
            ctx,
            input(ctx.params, ctx.body, ctx.idempotencyKey),
            clock,
            ctx.transaction,
          )
        },
        handle: async (ctx) => {
          if (!ctx.transaction || !ctx.idempotencyKey)
            throw new PlatformError('INTEGRITY_VIOLATION')
          return {
            status: 201,
            headers,
            body: await workflow().execute(
              ctx,
              input(ctx.params, ctx.body, ctx.idempotencyKey),
              clock,
              ctx.transaction,
            ),
          }
        },
      },
      deps,
    ),
  }
}
