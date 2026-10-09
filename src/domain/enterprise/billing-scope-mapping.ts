import type { EnterprisePeriod, EnterpriseScope } from './context'
import type { EnterpriseRevision } from './revision'
import type { ActualComponent, ActualCostKind } from '@/domain/platform/billing/actual-record'
import type { BillingOriginalRecord } from './billing-scope-comparison'
import type {
  BillingCounterfactualSelection,
  BillingCounterfactualBinding,
} from './billing-counterfactual'

import type { BillingFixedReference } from './billing-fixed-reference'
export type { BillingFixedReference } from './billing-fixed-reference'
/** 서버 번들 원문에서만 만드는 admission이다. legacy import의 이름이나 caller label은 증명이 아니다. */
export interface BillingDemoAdmission extends EnterpriseRevision, EnterpriseScope {
  readonly dataMode: 'demo'
  readonly importId: string
  readonly fixtureId: string
  readonly provider: string
  readonly externalAccountId: string
  readonly costKind: ActualCostKind
  readonly period: EnterprisePeriod
  readonly origin: 'bundled_synthetic_fixture'
  readonly syntheticDependency: true
  readonly rawBytesHash: string
  readonly parser: {
    readonly version: 'billing-csv/1'
    readonly artifactHash: string
    readonly fieldMappingHash: string
    readonly normalizedHash: string
  }
  readonly source: BillingFixedReference
  readonly capture: BillingFixedReference
  readonly rights: BillingFixedReference
  readonly evidence: BillingFixedReference
  readonly rows: readonly { readonly recordId: string; readonly original: BillingOriginalRecord }[]
}
export interface BillingMappingFields {
  readonly counterfactual?: BillingCounterfactualSelection
  readonly dataMode: 'demo'
  readonly serviceId: string
  readonly serviceRevisionId: string
  readonly planLedgerRevisionId: string
  readonly boundaryRevisionId: string
  readonly definitionRevisionId: string
  readonly selectedCostLineRevisionIds: readonly string[]
  readonly admissionIds: readonly string[]
  readonly components: readonly ActualComponent[]
  readonly rowRules: readonly {
    readonly sourceRecordId: string
    readonly economicEventId: string
  }[]
  readonly outcomeDatasetRevisionId: string | null
  readonly valueRevisionIds: readonly string[]
  readonly economicEvaluationRevisionId: string | null
}
export interface BillingMappingRevision extends EnterpriseRevision, EnterpriseScope {
  readonly counterfactual?: BillingCounterfactualBinding
  readonly dataMode: 'demo'
  readonly serviceId: string
  readonly service: BillingFixedReference
  readonly ledger: BillingFixedReference
  readonly boundary: BillingFixedReference
  readonly definition: BillingFixedReference
  readonly costLines: readonly BillingFixedReference[]
  readonly admissions: readonly BillingFixedReference[]
  readonly applicability: readonly BillingFixedReference[]
  readonly provider: string
  readonly externalAccountId: string
  readonly costKind: ActualCostKind
  readonly period: EnterprisePeriod
  readonly currency: string
  readonly recognitionBasis: 'period_cost' | 'nominal_cash'
  readonly components: readonly ActualComponent[]
  readonly rowRules: BillingMappingFields['rowRules']
  readonly outcome: BillingFixedReference | null
  readonly values: readonly BillingFixedReference[]
  readonly economicEvaluation: BillingFixedReference | null
  readonly syntheticDependency: true
}
export interface BillingMappingHead {
  readonly revision: BillingMappingRevision
  readonly generation: number
}
