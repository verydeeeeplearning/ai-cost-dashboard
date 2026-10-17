import type { EnterpriseScope, EnterprisePeriod } from '@/domain/enterprise/context'
import type { PortfolioEvaluationDocument } from './portfolio-evaluation'
import type { DecisionEvaluationDocument } from './decision-evaluation'
import type { DecisionWorkflowEvaluationDocument } from './decision-workflow-evaluation'
import type { SupplyChainEvaluationDocument } from './supply-chain-evaluation'
import type { ResultDocument3 } from '@/application/tca/documents'
import type { EconomicEvaluationResult1 } from '@/domain/enterprise/economic-evaluation'

export const ENTERPRISE_REVIEW_TARGETS = [
  'portfolio',
  'decision_case',
  'business_service',
  'resource_pool',
  'commercial_contract',
  'project',
] as const
export type EnterpriseReviewTarget = (typeof ENTERPRISE_REVIEW_TARGETS)[number]
export const ENTERPRISE_REVIEW_STATUSES = [
  'draft',
  'frozen',
  'selected',
  'deferred',
  'validation_requested',
  'authorized',
  'budget_linked',
  'revision_changed',
  'archived',
  'restricted',
] as const
export type EnterpriseReviewStatus = (typeof ENTERPRISE_REVIEW_STATUSES)[number]
export const ENTERPRISE_REVIEW_REPORT_KINDS = ['portfolio', 'decision', 'tca', 'economic'] as const
export type EnterpriseReviewReportKind = (typeof ENTERPRISE_REVIEW_REPORT_KINDS)[number]
export interface EnterpriseReviewFilter {
  readonly period: EnterprisePeriod | null
  readonly targetKind: EnterpriseReviewTarget | null
  readonly status: EnterpriseReviewStatus | null
  readonly search: string
  readonly limit: number
  readonly sort: 'created_desc_id_asc'
}
export interface EnterpriseReviewSeek {
  readonly createdAt: string
  readonly key: string
}
export interface EnterpriseReviewCandidate extends EnterpriseReviewSeek {
  readonly targetKind: EnterpriseReviewTarget
  readonly targetId: string
  readonly revisionId: string
  readonly name: string
  readonly period: EnterprisePeriod
  readonly currency: string | null
  readonly report: { readonly kind: EnterpriseReviewReportKind; readonly runId: string } | null
}
export interface EnterpriseReviewFixedRef {
  readonly kind: EnterpriseReviewReportKind
  readonly runId: string
  readonly revisionId: string
  readonly format: string
  readonly version: number
  readonly engineVersion: string
  readonly inputHash: string
  readonly resultHash: string
  readonly fingerprint: string
  readonly fingerprintBasis: 'document_fingerprint' | 'revision_payload_hash'
}
export interface EnterpriseReviewItem extends EnterpriseReviewCandidate {
  readonly scope: EnterpriseScope
  readonly status: EnterpriseReviewStatus
  readonly fixed: EnterpriseReviewFixedRef | null
  readonly syntheticDependency: boolean
  readonly restrictions: readonly string[]
  readonly detailPath: string
}
export interface EnterpriseReviewPage {
  readonly items: readonly EnterpriseReviewItem[]
  readonly nextCursor: string | null
  readonly filter: EnterpriseReviewFilter
  readonly scope: EnterpriseScope
  readonly asOf: string
}
export type EnterpriseReviewFixedDocument =
  | PortfolioEvaluationDocument
  | DecisionEvaluationDocument
  | DecisionWorkflowEvaluationDocument
  | SupplyChainEvaluationDocument
  | ResultDocument3
  | EconomicEvaluationResult1
export interface EnterpriseReviewReturnPosition {
  readonly scope: EnterpriseScope
  readonly path: string
  readonly filter: EnterpriseReviewFilter
  readonly period: EnterprisePeriod
  readonly selection: { readonly kind: EnterpriseReviewReportKind; readonly runId: string }
}
/** document 전체를 한 보호 그룹으로 다뤄 제한 원금을 파생값으로 역산하지 못하게 한다. */
export interface EnterpriseReviewReport {
  readonly format: 'ai-cost-dashboard/enterprise-review-report'
  readonly version: 1
  readonly scope: EnterpriseScope
  readonly fixed: EnterpriseReviewFixedRef
  readonly engineRefs: readonly EnterpriseReviewFixedRef[]
  readonly name: string
  readonly period: EnterprisePeriod
  readonly currency: string | null
  readonly syntheticDependency: boolean
  readonly outputPolicy: {
    readonly version: 'enterprise-review-output/1'
    readonly projection: 'full' | 'restricted'
    readonly maskedFields: readonly string[]
  }
  readonly projectionHash: string
  readonly document: EnterpriseReviewFixedDocument | null
  readonly restrictions: readonly string[]
  readonly returnPosition: EnterpriseReviewReturnPosition
}
