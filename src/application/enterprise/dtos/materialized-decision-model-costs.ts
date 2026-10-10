import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  DecisionModelCostProjection,
  DecisionModelCostProjectionSelection,
} from './decision-model-cost-projection'

export interface MaterializeDecisionModelCostsSelection {
  readonly scope: EnterpriseScope
  readonly caseId: string
  readonly evaluationRunId: string
  readonly modelSourceManifestHash: string
  readonly projectionSelection: DecisionModelCostProjectionSelection
}
export interface MaterializeDecisionModelCostsInput extends MaterializeDecisionModelCostsSelection {
  readonly expectedProjectionHash: string
}
export interface MaterializedDecisionModelCosts {
  readonly projection: DecisionModelCostProjection
  readonly alternatives: readonly {
    readonly alternativeRevisionId: string
    readonly status: 'materialized' | 'unavailable'
    readonly boundaryRevisionId: string | null
    readonly boundaryHash: string | null
    readonly ledgerId: string | null
    readonly ledgerRevisionId: string | null
    readonly ledgerHash: string | null
    readonly missingFields: readonly string[]
  }[]
}
