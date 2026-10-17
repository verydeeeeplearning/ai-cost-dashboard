import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseCostValueDto } from './context'
import type { InvestmentCashFlowInput } from '@/domain/enterprise/investment-cash-flow'
import type { EnterpriseEvidenceRef } from '@/domain/enterprise/context'
import type { EnterpriseDataReference } from '../access'

export interface FixedDecisionMacroPolicy extends DecisionMacroInvestmentSelection {
  readonly format: 'ai-cost-dashboard/fixed-macro-discount-policy'
  readonly version: 1
  readonly caseRevisionId: string
  readonly serviceId: string
  readonly serviceRevisionId: string
  readonly input: InvestmentCashFlowInput
  readonly cashFlowInputHash: string
  readonly cashFlowSource?: { readonly revisionId: string; readonly payloadHash: string }
  readonly macroEvidence: { readonly ref: EnterpriseEvidenceRef; readonly evidenceHash: string }
  readonly adoptionReason: string
  readonly dataReferences: readonly EnterpriseDataReference[]
  readonly syntheticDependency: true
}

export interface DecisionMacroInvestmentSelection extends EnterpriseScope {
  readonly caseId: string
  readonly evaluationRunId: string
  readonly evaluationFingerprint: string
  readonly alternativeRevisionId: string
}
export interface DecisionMacroInvestmentPreviewDto extends DecisionMacroInvestmentSelection {
  readonly basis: 'fixed_cash_flow_and_adopted_macro'
  readonly candidates: readonly {
    readonly id: string
    readonly title: string
    readonly policyEvidenceId: string
    readonly policyEvidenceHash: string
    readonly cashFlowInputHash: string
    readonly available: boolean
    readonly reasonCode: string | null
  }[]
  readonly selectedPolicyId: string | null
  readonly policySourceContext: null | {
    readonly evaluationRunId: string
    readonly evaluationFingerprint: string
    readonly caseRevisionId: string
  }
  readonly reference: null | {
    readonly seriesCode: '722Y001'
    readonly itemCode: '0101000'
    readonly frequency: 'daily'
    readonly observationDate: '2024-11-28'
    readonly publicationDate: '2024-11-28'
    readonly sourceUnit: 'annual_percent'
    readonly reportedValue: string
    readonly adoptedFraction: string | null
    readonly sourceLocation: string
    readonly evidenceId: string
    readonly evidenceHash: string
    readonly currentRateConfirmed: false
    readonly companyWaccConfirmed: false
  }
  readonly cashFlowReady: boolean
  readonly npv: EnterpriseCostValueDto
  readonly reasonCode: string | null
  readonly syntheticDependency: boolean
  readonly financeConfirmed: false
}
