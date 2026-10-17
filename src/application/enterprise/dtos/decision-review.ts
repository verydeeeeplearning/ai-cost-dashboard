import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionCaseRevision, DecisionRecord } from '@/domain/enterprise/decision-case'
import type { AlternativeRevision } from '@/domain/enterprise/alternative'
import type { CommercialContractRevision } from '@/domain/enterprise/commercial-contract'
import type { DecisionPortfolioJson, DecisionPortfolioView } from './decision-portfolio'
import type { DecisionReviewRequestList } from './decision-review-request'
import type { ContractTransitionPreviewResult } from './contract-transition-preview'
import type {
  StoredDecisionEvaluation,
  StoredDecisionWorkflowEvaluation,
} from '../ports/enterprise-evaluation-repository'
import type { DecisionWorkspaceDto } from './decision-workspace'
import type { StoredSupplyChainEvaluation } from './supply-chain-evaluation'
import type { SupplyChainComparisonDto } from './supply-chain-comparison'
import type { CostLedgerRevision } from '@/domain/tca/cost-ledger'
import type { TcaPlanResult } from '@/application/tca/documents'
import type {
  PaymentClassificationSelection,
  PaymentClassificationSummary,
} from './payment-classification'

export interface ReadDecisionReviewInput {
  readonly scope: EnterpriseScope
  readonly caseId: string
  readonly evaluationRunId: string
  readonly fingerprint: string
  readonly paymentClassificationId?: string
  readonly contractVersion?: 'token-supply-chain/1'
}
export interface DecisionReviewAction {
  readonly allowed: boolean
  readonly reasonCode: string | null
}
export interface DecisionReviewView extends EnterpriseScope {
  readonly workspace: DecisionWorkspaceDto | null
  readonly caseId: string
  readonly caseRevision: DecisionCaseRevision
  readonly evaluation:
    StoredDecisionEvaluation | StoredDecisionWorkflowEvaluation | StoredSupplyChainEvaluation
  readonly contractVersion?: 'token-supply-chain/1'
  readonly supplyChain?: SupplyChainComparisonDto
  readonly alternatives: readonly DecisionPortfolioJson<AlternativeRevision>[]
  readonly currentDecision: DecisionRecord | null
  readonly currentDecisionMatchesEvaluation: boolean
  readonly reviewRequests: DecisionReviewRequestList
  readonly relatedInvestments: readonly DecisionPortfolioView[]
  readonly g06: {
    readonly basis: 'fixed_contract_payment_events'
    readonly sourceLedgerReason?: 'TCA_SOURCE_UNCONFIRMED'
    readonly initialExpenditure: PaymentClassificationSummary['initialExpenditure']
    readonly capitalExpenditure: PaymentClassificationSummary['capitalExpenditure']
    readonly paymentClassifications: PaymentClassificationSelection
    readonly sourceLedgers: readonly {
      readonly alternativeRevisionId: string
      readonly evaluationRunId: string
      readonly ledger: DecisionPortfolioJson<CostLedgerRevision>
      readonly recognizedCosts: TcaPlanResult
    }[]
    readonly alternatives: readonly {
      readonly alternativeRevisionId: string
      readonly contracts: readonly DecisionPortfolioJson<CommercialContractRevision>[]
      readonly timeline: ContractTransitionPreviewResult | null
      readonly reasonCode: string | null
      readonly paymentClassification: PaymentClassificationSummary
    }[]
  }
  readonly actions: {
    readonly recordSelection: DecisionReviewAction
    readonly createReviewRequest: DecisionReviewAction
    readonly selectInvestment: DecisionReviewAction
    readonly approveInvestment: DecisionReviewAction
    readonly linkBudget: DecisionReviewAction
  }
  readonly syntheticDependency: boolean
}
