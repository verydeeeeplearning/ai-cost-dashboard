import type {
  EnterprisePeriod,
  EnterpriseScope,
  EnterpriseEvidenceRef,
} from '@/domain/enterprise/context'
import type { HistoricalElectricityAdoption } from '@/domain/enterprise/historical-electricity-reference'
import type { KoreanElectricityInput } from '@/domain/enterprise/korean-electricity-cost'
import type { EnterpriseDataReference } from '../access'

export interface PublicElectricityCaseSelection extends EnterpriseScope {
  readonly caseId: string
  readonly evaluationRunId: string
  readonly evaluationFingerprint: string
  readonly alternativeRevisionId: string
}
/** 수치는 합성 시스템 자료에서 공급하며 HTTP 명령에는 받지 않습니다. */
export interface SyntheticElectricityProfile extends EnterpriseScope {
  readonly format: 'ai-cost-dashboard/synthetic-electricity-profile'
  readonly version: 1
  readonly caseId: string
  readonly caseRevisionId: string
  readonly evaluationRunId: string
  readonly evaluationFingerprint: string
  readonly alternativeRevisionId: string
  readonly serviceId: string
  readonly serviceRevisionId: string
  readonly period: EnterprisePeriod
  readonly policyVersion: 'synthetic-company-electricity/1'
  readonly billingCycle: {
    readonly kind: 'synthetic_utc_calendar_month'
    readonly period: EnterprisePeriod
  }
  readonly tariffReference: {
    readonly revisionId: string
    readonly itemId: string
    readonly normalizedHash: string
  }
  readonly input: Omit<KoreanElectricityInput, 'tariffs'>
  readonly adoption: HistoricalElectricityAdoption
  readonly dataReferences: readonly EnterpriseDataReference[]
  readonly syntheticDependency: true
}
export interface FixedElectricityEvidence {
  readonly ref: EnterpriseEvidenceRef
  readonly evidenceHash: string
}
