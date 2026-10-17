import type { calculateDecisionRoleLabor } from '@/domain/enterprise/decision-role-labor'
import type { EnterpriseScope, EnterprisePeriod } from '@/domain/enterprise/context'
import type { CostValue } from '@/domain/value-objects/cost-value'
import type { Money } from '@/domain/value-objects/money'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type {
  DecisionModelCostSource,
  DecisionModelFixedCostClassification,
} from '@/domain/tca/decision-model-cost-source'

export interface DecisionModelCostProjectionSelection {
  readonly recognitionBasis: 'period_cost'
  readonly fixedCostClassifications: readonly (DecisionModelFixedCostClassification & {
    readonly alternativeRevisionId: string
  })[]
}
export type DecisionModelCostLineDraft = Omit<
  CostLineRevision,
  | keyof EnterpriseScope
  | 'id'
  | 'entityId'
  | 'revisionNo'
  | 'parentRevisionId'
  | 'createdAt'
  | 'createdBy'
  | 'payloadHash'
  | 'boundaryRevisionId'
  | 'economicEventId'
  | 'ownerRole'
> & { readonly schemaVersion: 4; readonly sourceDecisionModel: DecisionModelCostSource }
export interface DecisionModelAlternativeCostProjection {
  readonly roleLaborRows?: ReturnType<typeof calculateDecisionRoleLabor>['rows']
  readonly alternativeRevisionId: string
  readonly projectionHash: string
  readonly status: 'projected' | 'incomplete' | 'unknown'
  readonly rows: readonly DecisionModelCostLineDraft[]
  readonly total: CostValue
  readonly oracleTotal: CostValue
  readonly unclassifiedFixedCost: Money | null
  readonly missingFields: readonly string[]
  readonly eligibleForMaterialization: boolean
}
export interface DecisionModelCostProjection extends EnterpriseScope {
  readonly format: 'ai-cost-dashboard/decision-model-cost-projection'
  readonly version: 1
  readonly policyVersion: DecisionModelCostSource['projectionPolicyVersion']
  readonly analysisEngineArtifactHash: string
  readonly model: {
    readonly id: string
    readonly hash: string
    readonly sourceManifestHash: string
  }
  readonly sourceEvaluation: { readonly id: string; readonly fingerprint: string }
  readonly case: { readonly id: string; readonly revisionId: string }
  readonly costScope: 'direct_only'
  readonly recognitionBasis: 'period_cost'
  readonly period: EnterprisePeriod
  readonly currency: string
  readonly baseDemand: DecisionModelCostSource['baseDemand']
  readonly selection: DecisionModelCostProjectionSelection
  readonly alternatives: readonly DecisionModelAlternativeCostProjection[]
  readonly projectionHash: string
  readonly claimEligibility: {
    readonly fullTca: false
    readonly avoidedCash: false
    readonly realizedSavings: false
  }
}
