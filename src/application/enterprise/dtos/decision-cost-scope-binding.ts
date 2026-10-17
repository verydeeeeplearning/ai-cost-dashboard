import type { EnterpriseScope } from '@/domain/enterprise/context'
export const DECISION_COST_SCOPE_BINDING_METHOD = 'synthetic-company-cost-scope/1'
export const DECISION_COST_SCOPE_BINDING_TAG = 'synthetic-cost-scope:'
export interface DecisionCostScopeBinding extends EnterpriseScope {
  readonly format: 'ai-cost-dashboard/decision-cost-scope-binding'
  readonly version: 1
  readonly serviceId: string
  readonly originalSnapshotLedgerRevisionId: string
  readonly originalSnapshotHash: string
  readonly derivedBoundaryRevisionId: string
  readonly derivedBoundaryHash: string
  readonly derivedLedgerRevisionId: string
  readonly derivedLedgerHash: string
  readonly settingsEvidenceRevisionId: string
  readonly settingsEvidenceHash: string
  readonly settingsSourceRevisionId: string
  readonly profileHash: string
  readonly partialScope: 'model_api_usage_only'
  readonly periodComplete: boolean
  readonly includedSourceIds?: readonly string[]
  readonly syntheticDependency: true
}
