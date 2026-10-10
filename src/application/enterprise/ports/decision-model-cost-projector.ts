import type { DecisionAnalysisModel } from '@/domain/enterprise/decision-analysis-model'
import type {
  DecisionModelCostProjection,
  DecisionModelCostProjectionSelection,
} from '../dtos/decision-model-cost-projection'
export interface DecisionModelCostProjector {
  project(
    model: DecisionAnalysisModel,
    selection: DecisionModelCostProjectionSelection,
    artifactHash?: string,
  ): Promise<DecisionModelCostProjection>
}
