import type { EnterprisePeriod } from '@/domain/enterprise/context'
export interface SyntheticCompanyUsagePlanBasis {
  readonly sourceEvidenceRevisionId: string
  readonly sourceEvidenceHash: string
  readonly ledgerRevisionId: string
  readonly declaredAt: string
  readonly adoptedAt: string
  readonly partialScope: 'model_api_usage_only'
  readonly currency: 'USD' | 'KRW'
  readonly monthlyAmount: string
  readonly period: EnterprisePeriod
  readonly syntheticDependency: true
}
