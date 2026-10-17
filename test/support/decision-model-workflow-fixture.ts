import type { DecisionModelCostProjector } from '@/application/enterprise/ports/decision-model-cost-projector'
import { MaterializeDecisionModelWorkflow } from '@/application/enterprise/use-cases/materialize-decision-model-workflow'
import { MaterializeDecisionModelCosts } from '@/application/enterprise/use-cases/materialize-decision-model-costs'
import { createDecisionPlanningBrowserFixture } from './decision-workspace-browser-fixture'

/** 기존 계획 fixture의 실제 고정 모델과 저장 포트를 그대로 사용합니다. */
export async function createDecisionModelWorkflowFixture(
  projector?: DecisionModelCostProjector,
  options: { readonly multiRole?: boolean } = {},
) {
  const f = await createDecisionPlanningBrowserFixture(options)
  try {
    const writer = new MaterializeDecisionModelCosts({ ...f.deps, hydrator: f.hydrator, projector })
    const workflow = new MaterializeDecisionModelWorkflow({ ...f.deps, writer })
    const selection = {
      ...f.bootstrap,
      modelSourceManifestHash: f.planning.sensitivityModel.sourceManifestHash,
      projectionSelection: {
        recognitionBasis: 'period_cost' as const,
        fixedCostClassifications: [],
      },
    }
    const projection = await writer.preview(f.context, selection)
    const input = {
      ...selection,
      expectedProjectionHash: projection.projectionHash,
      expectedCaseRevisionId: f.planning.sensitivityModel.selection.caseRevisionId,
      logicalCommandId: 'model-workflow-first',
    }
    const counts = async () =>
      (
        await f.f.database.client.query<{
          ledgers: number
          tca: number
          workflows: number
          audits: number
        }>(
          'select (select count(*)::int from tca_ledger_revisions) ledgers,(select count(*)::int from tca_evaluations) tca,(select count(*)::int from enterprise_decision_evaluations) workflows,(select count(*)::int from audit_events) audits',
        )
      ).rows[0]!
    return { f, writer, workflow, input, counts }
  } catch (error) {
    await f.close()
    throw error
  }
}
