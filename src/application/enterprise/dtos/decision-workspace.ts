import type { DecisionComparisonGraphsDto } from '../mappers/decision-comparison-graphs'
import type { DecisionCaseViewDto } from './decisions'
import type { DecisionModelCostOrigin } from './decision-model-cost-preview'

export type DecisionWorkspaceGraph =
  | {
      readonly graphId: 'G01' | 'G02' | 'G05'
      readonly status: 'not_available'
      readonly reasonCode: 'GRAPH_NOT_IMPLEMENTED'
    }
  | {
      readonly graphId: 'G03' | 'G04'
      readonly status: 'available'
      readonly payload: DecisionComparisonGraphsDto['graphs'][number]
    }

export interface DecisionWorkspaceDto {
  readonly format: 'ai-cost-dashboard/decision-view'
  readonly version: 1
  readonly viewKind: 'workspace'
  readonly context: DecisionComparisonGraphsDto['context'] & { readonly caseId: string }
  readonly basis: DecisionComparisonGraphsDto['basis']
  readonly comparisonScope: DecisionComparisonGraphsDto['comparisonScope']
  readonly syntheticDependency: boolean
  readonly decisionCase: DecisionCaseViewDto
  readonly availability: 'ready' | 'partial'
  readonly freshness: {
    readonly generatedAt: string
    readonly evaluationCreatedAt: string
    readonly currentCaseRevisionId: string | null
    readonly headChanged: boolean
    readonly dataThrough: string | null
    readonly sourceStatus: 'not_checked' | 'reported'
    readonly sourceCount: number | null
    readonly hasMore: boolean | null
    readonly collectionBasis: 'fixed_evaluation_sources_current_checkpoints' | null
    readonly reasonCodes: readonly string[]
  }
  readonly summary: {
    readonly baselineAlternativeRevisionId: string
    readonly fullTcaRanking: DecisionComparisonGraphsDto['fullTcaRanking']
    readonly selectionRecommended: false
  }
  readonly charts: readonly DecisionWorkspaceGraph[]
  readonly table: DecisionComparisonGraphsDto['table']
  readonly modelCostOrigins?: readonly DecisionModelCostOrigin[]
  readonly evidenceNeeds: readonly {
    readonly alternativeRevisionId: string
    readonly missingCostFields: readonly string[]
    readonly costReasonCode: string | null
    readonly comparisonDifferences: readonly string[]
    readonly undeterminedRequiredConstraintIds: readonly string[]
    readonly numericQualityReasonCode: string | null
    readonly scenarioRangeReasonCode: string
  }[]
  readonly actions: readonly {
    readonly actionId: 'read_graph_details' | 'evaluate_automatic'
    readonly available: boolean
    readonly reasonCodes: readonly string[]
    readonly requiresMutationRecheck: boolean
  }[]
}

export interface DecisionWorkspaceGraphDetailDto {
  readonly format: 'ai-cost-dashboard/decision-graph-detail'
  readonly version: 1
  readonly context: DecisionWorkspaceDto['context']
  readonly basis: DecisionWorkspaceDto['basis']
  readonly comparisonScope: DecisionWorkspaceDto['comparisonScope']
  readonly syntheticDependency: boolean
  readonly graphId: 'G03' | 'G04'
  readonly point: DecisionComparisonGraphsDto['table'][number]
}
