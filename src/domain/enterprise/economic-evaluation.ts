import type { EnterpriseScope, EnterprisePeriod } from './context'
import type { EnterpriseRevision } from './revision'
export interface EconomicEvaluationResult1 {
  readonly format: 'ai-cost-dashboard/economic-evaluation'
  readonly version: 1
  readonly engineVersion: 'enterprise-economic-1.0.0'
  readonly policyVersion: 'scope-value-1'
  readonly organizationId: string
  readonly dataMode: EnterpriseScope['dataMode']
  readonly serviceId: string
  readonly period: EnterprisePeriod
  readonly currency: string
  readonly syntheticDependency: boolean
  readonly inputHash: string
  readonly resultHash: string
  readonly manifest: {
    readonly costLedgerRevisionId: string
    readonly costLedgerHash: string
    readonly boundaryRevisionId: string
    readonly boundaryHash: string
    readonly outcomeDatasetRevisionId: string
    readonly outcomeDatasetHash: string
    readonly definitionRevisionId: string
    readonly definitionHash: string
    readonly valueRevisions: readonly { readonly id: string; readonly payloadHash: string }[]
    readonly investmentAssumption: string | null
  }
  readonly cost: {
    readonly status: 'calculated' | 'unknown' | 'not_applicable'
    readonly amount: string | null
    readonly knownPartial: string | null
    readonly reasonCode: string | null
    readonly missingFields: readonly string[]
  }
  readonly outcome: {
    readonly status: 'calculated' | 'unknown'
    readonly value: string | null
    readonly reasonCode: string | null
  }
  readonly value: {
    readonly status: 'calculated' | 'unknown'
    readonly netBenefit: string | null
    readonly reasonCode: string | null
    readonly basis: 'assumed' | 'finance_confirmed' | null
  }
  readonly roi: {
    readonly status: 'calculated' | 'unknown' | 'not_applicable'
    readonly ratio: string | null
    readonly basis: 'investment_assumption' | null
    readonly reasonCode: string | null
  }
  readonly restrictionCodes: readonly string[]
}
export interface EconomicEvaluationRevision extends EnterpriseScope, EnterpriseRevision {
  readonly recordKind: 'economic_evaluation'
  readonly serviceId: string
  readonly document: EconomicEvaluationResult1
}
