import type { EnterpriseScope, EnterpriseEvidenceRef } from '@/domain/enterprise/context'
import type { EnterpriseDataReference } from '../access'
import type { ServiceWorkloadBinding } from '@/domain/enterprise/service-workload-binding'
import type {
  WorkloadRegistration,
  WorkloadScenarioSource,
  WorkloadSplitPolicy,
  WorkloadSplitPolicyRevision,
} from '@/domain/enterprise/workload-mapping'
export interface WorkloadMappingRepository {
  readScenarioSource(
    scope: EnterpriseScope,
    input: { projectId: string; scenarioRevisionId: string },
  ): Promise<WorkloadScenarioSource | null>
  getRegistration(
    scope: EnterpriseScope,
    projectWorkloadId: string,
    scenarioRevisionId: string,
  ): Promise<WorkloadRegistration | null>
  getBinding(scope: EnterpriseScope, bindingId: string): Promise<ServiceWorkloadBinding | null>
  saveRegistration(registration: WorkloadRegistration): Promise<void>
  validateEvidence(
    scope: EnterpriseScope,
    refs: readonly EnterpriseEvidenceRef[],
    targetRevisionIds: readonly string[],
    purpose: 'read' | 'process',
  ): Promise<readonly EnterpriseDataReference[]>
}
export interface WorkloadSplitPolicyRepository {
  insert(identity: WorkloadSplitPolicy): Promise<void>
  getById(scope: EnterpriseScope, id: string): Promise<WorkloadSplitPolicy | null>
  getRevision(scope: EnterpriseScope, id: string): Promise<WorkloadSplitPolicyRevision | null>
  listRevisions(
    scope: EnterpriseScope,
    id: string,
    limit: number,
  ): Promise<readonly WorkloadSplitPolicyRevision[]>
  saveRevision(
    scope: EnterpriseScope,
    input: {
      revision: WorkloadSplitPolicyRevision
      expectedRevisionId: string | null
      expectedGeneration: number
    },
  ): Promise<boolean>
}
