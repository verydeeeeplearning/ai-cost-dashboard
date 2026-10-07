import type { EnterpriseReadPorts, EnterpriseTransactionalPorts } from './enterprise-unit-of-work'
import type {
  WorkloadMappingRepository,
  WorkloadSplitPolicyRepository,
} from './workload-mapping-repository'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseDataMode } from '@/domain/enterprise/context'
export interface WorkloadMappingReadPorts extends EnterpriseReadPorts {
  readonly workloadMappings: Pick<
    WorkloadMappingRepository,
    'readScenarioSource' | 'getRegistration' | 'getBinding' | 'validateEvidence'
  >
  readonly splitPolicies: Pick<
    WorkloadSplitPolicyRepository,
    'getById' | 'getRevision' | 'listRevisions'
  >
}
export interface WorkloadMappingTransactionalPorts extends EnterpriseTransactionalPorts {
  readonly workloadMappings: WorkloadMappingRepository
  readonly splitPolicies: WorkloadSplitPolicyRepository
}
export interface WorkloadMappingUnitOfWork {
  readSnapshot<T>(work: (tx: WorkloadMappingReadPorts) => Promise<T>): Promise<T>
  writeSnapshot<T>(work: (tx: WorkloadMappingTransactionalPorts) => Promise<T>): Promise<T>
  run<T>(work: (tx: WorkloadMappingTransactionalPorts) => Promise<T>): Promise<T>
}
export interface WorkloadMappingAuditChange {
  readonly kind: 'registration' | 'binding' | 'split_policy'
  readonly organizationId: string
  readonly dataMode: EnterpriseDataMode
  readonly projectId: string
  readonly projectWorkloadId: string
  readonly scenarioRevisionId: string
  readonly targetId: string
  readonly beforeRevisionId: string | null
  readonly afterRevisionId: string
  readonly generation: number
}
export type WorkloadMappingAuditRecorder = (
  context: RequestContext,
  change: WorkloadMappingAuditChange,
  tx: WorkloadMappingTransactionalPorts,
) => Promise<void>
