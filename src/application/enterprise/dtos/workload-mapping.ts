import type { EnterpriseEvidenceRef, EnterpriseQuantity } from '@/domain/enterprise/context'
import type {
  WorkloadRegistration,
  WorkloadSplitPolicy,
  WorkloadSplitPolicyRevision,
} from '@/domain/enterprise/workload-mapping'
import type {
  ServiceWorkloadBinding,
  ServiceWorkloadBindingRevision,
} from '@/domain/enterprise/service-workload-binding'
export interface WorkloadRegistrationFields {
  readonly projectId: string
  readonly scenarioRevisionId: string
  readonly expectedScenarioHeadRevisionId: string
  readonly expectedInputHash: string
  readonly projectWorkloadId?: string
  readonly templateWorkloadId: string
  readonly quantity: EnterpriseQuantity
  readonly assumptionReason: string
}
export interface WorkloadBindingFields {
  readonly projectId: string
  readonly projectWorkloadId: string
  readonly scenarioRevisionId: string
  readonly allocations: readonly {
    readonly serviceId: string
    readonly serviceRevisionId: string
    readonly quantity: string
    readonly share: string
  }[]
  readonly unallocatedQuantity: string
  readonly unallocatedShare: string
  readonly evidence: readonly EnterpriseEvidenceRef[]
  readonly splitPolicyRevisionId: string | null
}
export type WorkloadSplitFields = Omit<WorkloadBindingFields, 'splitPolicyRevisionId'> & {
  readonly reason: string
}
export interface WorkloadBindingView {
  readonly splitPolicy: { readonly entityId: string; readonly revisionId: string } | null
  readonly binding: ServiceWorkloadBinding
  readonly revision: ServiceWorkloadBindingRevision
  readonly quantityBasis: 'declared_assumption' | 'legacy_declared'
  readonly syntheticDependency: true
}
export interface WorkloadSplitView {
  readonly policy: WorkloadSplitPolicy
  readonly revision: WorkloadSplitPolicyRevision
  readonly quantityBasis: 'declared_assumption' | 'legacy_declared'
  readonly syntheticDependency: true
}
export type WorkloadRegistrationView = WorkloadRegistration
