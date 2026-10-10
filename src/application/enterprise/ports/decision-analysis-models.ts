import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionAnalysisModel } from '@/domain/enterprise/decision-analysis-model'
export interface DecisionAnalysisModelReader {
  getByEvaluation(
    scope: EnterpriseScope,
    evaluationRunId: string,
  ): Promise<DecisionAnalysisModel | null>
  getByManifestHash(
    scope: EnterpriseScope,
    sourceManifestHash: string,
  ): Promise<DecisionAnalysisModel | null>
}
export interface DecisionAnalysisModelRepository extends DecisionAnalysisModelReader {
  saveFixed(model: DecisionAnalysisModel): Promise<void>
}
