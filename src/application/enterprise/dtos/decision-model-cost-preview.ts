import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseCostValueDto, EnterpriseCostAmountDto } from './context'

export interface DecisionModelCostOrigin {
  readonly alternativeRevisionId: string
  readonly sourceEvaluationRunId: string
  readonly modelSourceManifestHash: string
  readonly unclassifiedFixedCost: EnterpriseCostAmountDto | null
  readonly missingFields: readonly string[]
  readonly purpose: 'conditional_operating_estimate'
}
export interface DecisionModelCostPreview {
  readonly format: 'ai-cost-dashboard/decision-model-cost-preview'
  readonly context: EnterpriseScope & { readonly caseId: string; readonly evaluationRunId: string }
  readonly startAvailable: boolean
  readonly reasonCodes: readonly string[]
  readonly applied: readonly DecisionModelCostOrigin[]
  readonly model: {
    readonly caseRevisionId: string
    readonly sourceManifestHash: string
    readonly projectionHash: string
    readonly alternatives: readonly {
      readonly alternativeRevisionId: string
      readonly isBaseline: boolean
      readonly cost: EnterpriseCostValueDto
      readonly unclassifiedFixedCost: EnterpriseCostAmountDto | null
      readonly missingFields: readonly string[]
      readonly eligible: boolean
    }[]
  } | null
}
