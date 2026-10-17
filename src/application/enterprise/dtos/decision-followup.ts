import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionCaseRevision, DecisionRecord } from '@/domain/enterprise/decision-case'
import type { DecisionExecutionView } from './decision-execution-plan'
import type { DecisionFollowupComparisonDocument } from './decision-followup-comparison'
import type { DecisionWorkItemDto } from './decision-work-items'
import type { DecisionPortfolioView } from './decision-portfolio'
import type { DecisionValueAttributionView } from './decision-value-attribution'
import type { SyntheticCompanyUsagePlanBasis } from './synthetic-company-usage-plan-basis'
import type { SupplyChainFollowupDto } from './supply-chain-followup'

interface ReadDecisionFollowupBase {
  readonly scope: EnterpriseScope
  readonly caseId: string
  readonly decisionRecordId: string
  readonly comparisonId?: string
}
export interface ReadSupplyChainFollowupInput extends ReadDecisionFollowupBase {
  readonly contractVersion: 'token-supply-chain/1'
  readonly supplyChainEvaluationId: string
  readonly supplyChainFingerprint: string
  readonly alternativeRevisionId: string
  readonly observationEvidenceRevisionId?: string
}
export type ReadDecisionFollowupInput = ReadDecisionFollowupBase | ReadSupplyChainFollowupInput
export interface DecisionFollowupView extends EnterpriseScope {
  readonly caseId: string
  readonly caseRevision: DecisionCaseRevision
  readonly selection: DecisionRecord
  readonly evaluationFingerprint: string
  readonly syntheticSyncProfileKey: string | null
  readonly usagePlanBasis: SyntheticCompanyUsagePlanBasis | null
  readonly investments: readonly DecisionPortfolioView[]
  readonly executionPlans: readonly DecisionExecutionView[]
  readonly comparisons: {
    readonly selected: DecisionFollowupComparisonDocument | null
    readonly candidates: readonly Pick<
      DecisionFollowupComparisonDocument,
      'id' | 'payloadHash' | 'createdAt' | 'syntheticDependency'
    >[]
  }
  readonly currentRestrictions: readonly string[]
  readonly valueAttributions: readonly DecisionValueAttributionView[]
  readonly followup: { readonly items: readonly DecisionWorkItemDto[]; readonly complete: boolean }
  readonly syntheticDependency: boolean
  readonly supplyChain?: SupplyChainFollowupDto
}
