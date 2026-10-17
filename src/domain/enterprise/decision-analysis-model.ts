import type { DecisionAnalysisRolePhaseBinding } from './decision-labor-phase'
import type { EnterpriseScope } from './context'
import type { DecisionDemandModel } from './decision-sensitivity-economics'
import type { DecisionEstimationPolicy } from './decision-estimation-policy'
import type { DecisionAnalysisLaborSelection } from './decision-analysis-labor'

export const DECISION_ANALYSIS_MODEL_POLICY = 'decision-analysis-model/1' as const
export const DECISION_ANALYSIS_ROLE_LABOR_MODEL_POLICY = 'decision-analysis-model/3' as const
export const DECISION_ANALYSIS_LABOR_MODEL_POLICY = 'decision-analysis-model/2' as const
export interface DecisionAnalysisModelBinding {
  readonly alternativeRevisionId: string
  readonly operatingRevisionId: string | null
  readonly inputPriceRevisionId: string | null
  readonly outputPriceRevisionId: string | null
}
/** 경제 수치는 기존 불변 원천에서 서버가 조립합니다. */
export interface FixDecisionAnalysisModelInput {
  readonly scope: EnterpriseScope
  readonly caseId: string
  readonly caseRevisionId: string
  readonly evaluationRunId: string
  readonly alternatives: readonly DecisionAnalysisModelBinding[]
  readonly fxRevisionId: string | null
  readonly temporalPolicy: 'snapshot_reference'
  readonly demandDomain: { readonly min: string; readonly max: string }
  readonly demandMultiplier: string
  readonly laborSelections?: readonly DecisionAnalysisLaborSelection[]
  readonly rolePhaseBindings?: readonly DecisionAnalysisRolePhaseBinding[]
}
export interface DecisionAnalysisPublicSource {
  readonly revisionId: string
  readonly sourceRevisionId: string
  readonly publisher: string
  readonly sourceLocation: string
  readonly attribution: string
  readonly licenseEvidenceLocation: string
  readonly licenseLocation: string
  readonly licenseName: string
  readonly observedAt: string
  readonly retrievedAt: string
  readonly effectivePeriod: null
  readonly excludedCostComponents: readonly string[]
  readonly restrictions: readonly string[]
}
export interface DecisionAnalysisModel extends EnterpriseScope {
  readonly format: 'ai-cost-dashboard/decision-analysis-model'
  readonly version: 1 | 2 | 3
  readonly id: string
  readonly createdAt: string
  readonly createdBy: string
  readonly selection: FixDecisionAnalysisModelInput
  readonly evaluationFingerprint: string
  readonly sourcePins: readonly {
    readonly kind:
      | 'operating'
      | 'alternative'
      | 'public_price'
      | 'public_fx'
      | 'public_labor'
      | 'role_phase_binding'
    readonly id: string
    readonly hash: string
  }[]
  readonly publicConversion: {
    readonly quotedCurrency: string
    readonly reportCurrency: string
    readonly fixedRate: string
    readonly appliedTo: 'token_prices_only'
    readonly applicationCount: 0 | 1
    readonly roundingPolicy: 'decimal12_half_even'
    readonly prices: readonly {
      readonly id: string
      readonly originalRate: string
      readonly unitQuantity: string
      readonly currency: string
      readonly convertedPerMillion: string
    }[]
  }
  readonly publicSnapshotHash: string
  readonly publicSources: readonly DecisionAnalysisPublicSource[]
  readonly modelPolicy:
    | typeof DECISION_ANALYSIS_MODEL_POLICY
    | typeof DECISION_ANALYSIS_LABOR_MODEL_POLICY
    | typeof DECISION_ANALYSIS_ROLE_LABOR_MODEL_POLICY
  readonly model: DecisionDemandModel
  readonly policy: DecisionEstimationPolicy
  readonly sourceManifestHash: string
  readonly payloadHash: string
}
