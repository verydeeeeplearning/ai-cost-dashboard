import type { EnterpriseScope, EnterprisePeriod } from '@/domain/enterprise/context'
import type { EnterpriseCostValueDto } from './context'
import type { EnterpriseEvidenceRef } from '@/domain/enterprise/context'
import type { EnterpriseDataReference } from '../access'

export interface PublicGpuSelection extends EnterpriseScope {
  readonly caseId: string
  readonly evaluationRunId: string
  readonly evaluationFingerprint: string
  readonly alternativeRevisionId: string
}
export interface PublicGpuProfileCandidateDto {
  readonly id: string
  readonly title: string
  readonly hosting: 'cloud_rental'
  readonly provider: 'AWS'
  readonly instanceType: 'p5.4xlarge' | 'p5.48xlarge'
  readonly gpusPerInstance: number
  readonly period: EnterprisePeriod
  readonly instanceCount: string
  readonly billedHoursPerInstance: string
  readonly billingUnit: 'instance_hour'
  readonly electricityPricing: 'not_separately_priced'
  readonly reference: {
    revisionId: string
    itemId: string
    normalizedHash: string
    sourceLocation: string
    rawBytesHash: string
    publishedAt: string
    retrievedAt: string
  }
  readonly available: boolean
  readonly reasonCode: string | null
  readonly cost: EnterpriseCostValueDto
  readonly assumptions: readonly string[]
  readonly syntheticDependency: true
}
export interface PublicGpuPreviewDto extends PublicGpuSelection {
  readonly candidates: readonly PublicGpuProfileCandidateDto[]
  readonly reasonCode: string | null
  readonly selection: 'server_profile_candidates'
  readonly currentCustomerPriceConfirmed: false
  readonly measuredCapacityConfirmed: false
  readonly syntheticDependency: true
}
export interface PublicGpuFromProfileInput extends PublicGpuSelection {
  readonly profileCandidateId: string
}
export interface FixedSyntheticCloudGpuProfile extends PublicGpuFromProfileInput {
  readonly format: 'ai-cost-dashboard/synthetic-cloud-gpu-profile'
  readonly version: 1
  readonly policyVersion: 'synthetic-company-cloud-gpu/1'
  readonly caseRevisionId: string
  readonly serviceId: string
  readonly serviceRevisionId: string
  readonly profile: PublicGpuProfileCandidateDto
  readonly referenceEvidence: { readonly ref: EnterpriseEvidenceRef; readonly payloadHash: string }
  readonly dataReferences: readonly EnterpriseDataReference[]
  readonly syntheticDependency: true
}
export interface PublicGpuConsumptionDto extends PublicGpuFromProfileInput {
  readonly profile: PublicGpuProfileCandidateDto
  readonly profileEvidence: { id: string; payloadHash: string }
  readonly providerInput: { id: string; payloadHash: string }
  readonly ledgerRevisionId: string
  readonly ledgerHash: string
  readonly tcaEvaluationRunId: string
  readonly tcaFingerprint: string
  readonly workflowEvaluationRunId: string
  readonly workflowFingerprint: string
  readonly cost: EnterpriseCostValueDto
  readonly syntheticDependency: true
}
