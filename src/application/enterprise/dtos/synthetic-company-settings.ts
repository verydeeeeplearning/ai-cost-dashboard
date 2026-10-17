import type { EnterpriseScope, EnterprisePeriod } from '@/domain/enterprise/context'
import type { DecisionMonitorSpecification } from './decision-monitor-samples'
import type { PreparedSyntheticCommercialFeed } from '../prepared-commercial-feed'
export const LEGACY_SYNTHETIC_COMPANY_PROFILE_KEY = 'company/customer-support/1'
export const SYNTHETIC_COMPANY_PROFILE_KEY = 'company/customer-support/2'

export interface SyntheticCompanySelection extends EnterpriseScope {
  readonly caseId: string
  readonly decisionRecordId: string
  readonly evaluationRunId: string
  readonly evaluationFingerprint: string
  readonly alternativeRevisionId: string
  readonly profileKey: string
}
/** 서버가 버전 고정한 합성 운영 설정입니다. 실적 입력이나 실제 고객 연동이 아닙니다. */
export interface SyntheticCompanyProfile {
  readonly key: string
  readonly version: string
  readonly serviceId: string
  readonly measurementBinding?: {
    readonly generatorVersion: 'commerce-decision-facts/3'
    readonly definitionKey: 'customer-support-company-cohort/v3'
    readonly populationId: 'customer-support-company-1000/v3'
    readonly expectedPopulationCount: '1000'
    readonly plannedJointPassedCount: '950'
    readonly plannedLaborMinutes: '12000'
    readonly laborScope: 'review_only'
    readonly roleBindings: readonly {
      readonly sourceRoleKey: 'support-reviewer'
      readonly roleId: string
    }[]
    readonly operatingPins: readonly { readonly id: string; readonly payloadHash: string }[]
  }
  readonly usagePlan?: {
    readonly policyVersion: 'synthetic-company-usage-plan/1'
    readonly declaredAt: string
    readonly currency: 'USD' | 'KRW'
    readonly monthlyAmount: string
    readonly partialScope: 'model_api_usage_only'
  }
  readonly feedBinding?: {
    readonly sourceId: string
    readonly serviceKey: 'customer-support' | 'support'
    readonly mappingRevisionId: string
    readonly mappingHash: string
    readonly serviceRevisionId: string
    readonly decisionExternalKey: 'synthetic-cs-configuration-review'
    readonly executionKey: 'synthetic-cs-rollout'
    readonly configurationKey: 'synthetic-api-small'
  }
  readonly monitors: readonly DecisionMonitorSpecification[]
  readonly coverage: {
    readonly populationId: string
    readonly cohortId: string
    readonly definitionRevisionIds: readonly string[]
    readonly targetCount: string
    readonly unit: string
  }
  readonly commercial: {
    readonly definitionRevisionId: string
    readonly period: EnterprisePeriod
    readonly unit: PreparedSyntheticCommercialFeed['unit']
  }
}
export interface SyntheticCompanySettings extends SyntheticCompanySelection {
  readonly preparedAt?: string
  readonly format: 'ai-cost-dashboard/synthetic-company-settings'
  readonly version: 1
  readonly purpose: 'synthetic_company_fixed_execution_configuration'
  readonly syntheticDependency: true
  readonly profile: SyntheticCompanyProfile
  readonly profileHash: string
  readonly commercialFeed: PreparedSyntheticCommercialFeed
}
export interface SyntheticCompanySettingsView {
  readonly sourceRevisionId: string
  readonly evidenceRevisionId: string
  readonly evidenceHash: string
  readonly settings: SyntheticCompanySettings
}
export function syntheticCompanySelectionOf(
  value: SyntheticCompanySelection,
): SyntheticCompanySelection {
  return {
    organizationId: value.organizationId,
    dataMode: value.dataMode,
    caseId: value.caseId,
    decisionRecordId: value.decisionRecordId,
    evaluationRunId: value.evaluationRunId,
    evaluationFingerprint: value.evaluationFingerprint,
    alternativeRevisionId: value.alternativeRevisionId,
    profileKey: value.profileKey,
  }
}
