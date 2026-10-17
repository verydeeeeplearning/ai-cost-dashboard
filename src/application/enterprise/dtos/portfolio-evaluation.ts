import type {
  PortfolioEvaluationResult,
  EvaluatePortfolioDomainInput,
} from '@/domain/enterprise/portfolio-evaluation'
import type { EnterpriseRecognitionBasis } from '@/domain/enterprise/context'
import type { EnterpriseCostValueDto } from './context'
import type { DecisionEvaluationDocument } from './decision-evaluation'
import type { DecisionWorkflowEvaluationDocument } from './decision-workflow-evaluation'
import type { SupplyChainEvaluationDocument } from './supply-chain-evaluation'
import type { ResultDocument3 } from '@/application/tca/documents'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLedgerRevision } from '@/domain/tca/cost-ledger'

export type PortfolioEvaluationDto = Omit<
  PortfolioEvaluationResult,
  'costs' | 'humanMinutesByRole' | 'inputManifest'
> & {
  readonly inputManifest: PortfolioEvaluationResult['inputManifest'] & {
    readonly engineArtifactHash: string
  }
  readonly costs: Readonly<Record<EnterpriseRecognitionBasis, EnterpriseCostValueDto>>
  readonly humanMinutesByRole: Readonly<Record<string, string | null>>
}
export interface CurrentPortfolioEvaluationDocument {
  readonly format: 'ai-cost-dashboard/portfolio-evaluation'
  readonly version: 2
  readonly engineVersion: 'enterprise-portfolio-2.0.0'
  readonly engineArtifactHash: string
  readonly inputManifestHash: string
  readonly resultHash: string
  readonly fingerprint: string
  readonly result: PortfolioEvaluationDto
}
export interface LegacyPortfolioEvaluationDocument {
  readonly format: 'ai-cost-dashboard/portfolio-evaluation'
  readonly version: 1
  readonly engineVersion: 'enterprise-portfolio-1.0.0'
  readonly inputManifestHash: string
  readonly resultHash: string
  readonly fingerprint: string
  readonly result: Omit<PortfolioEvaluationDto, 'inputManifest'> & {
    readonly inputManifest: Omit<
      PortfolioEvaluationResult['inputManifest'],
      'workflowCostOverlays' | 'engineVersion'
    > & { readonly engineVersion: 'enterprise-portfolio-1.0.0' }
  }
}
export type PortfolioEvaluationDocument =
  CurrentPortfolioEvaluationDocument | LegacyPortfolioEvaluationDocument
export interface EvaluatePortfolioInput extends EvaluatePortfolioDomainInput {
  readonly decisionDocuments: readonly {
    readonly evaluationRunId: string
    readonly document:
      | DecisionEvaluationDocument
      | DecisionWorkflowEvaluationDocument
      | SupplyChainEvaluationDocument
  }[]
  readonly workflowTcaSources?: readonly {
    readonly runId: string
    readonly document: ResultDocument3
    readonly boundary: CostBoundaryRevision
    readonly ledger: CostLedgerRevision
  }[]
}
