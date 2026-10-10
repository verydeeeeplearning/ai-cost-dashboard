import { createDecisionPlanningBrowserFixture } from './decision-workspace-browser-fixture'
import { MaterializeDecisionModelCosts } from '@/application/enterprise/use-cases/materialize-decision-model-costs'
import type { MaterializeDecisionModelCostsSelection } from '@/application/enterprise/dtos/materialized-decision-model-costs'

/** 기존 planning 격리 DB·writer·고정 모델만 재사용합니다. 고객·운영 연결은 만들지 않습니다. */
export async function createDecisionModelMaterializationFixture() {
  const f = await createDecisionPlanningBrowserFixture()
  const writer = new MaterializeDecisionModelCosts({
    unitOfWork: f.deps.unitOfWork,
    hasher: f.deps.hasher,
    capabilities: f.deps.capabilities,
    hydrator: f.hydrator,
  })
  const selection: MaterializeDecisionModelCostsSelection = {
    scope: f.bootstrap.scope,
    caseId: f.bootstrap.caseId,
    evaluationRunId: f.bootstrap.evaluationRunId,
    modelSourceManifestHash: f.model.sourceManifestHash,
    projectionSelection: { recognitionBasis: 'period_cost', fixedCostClassifications: [] },
  }
  return { ...f, writer, selection }
}
