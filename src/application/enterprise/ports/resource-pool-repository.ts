import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  ResourcePool,
  ResourcePoolRevision,
  ResourceUsageRevision,
} from '@/domain/enterprise/resource-pool'
import type { CommercialContractRevision } from '@/domain/enterprise/commercial-contract'
import type { ResourceUsageSource } from '@/domain/enterprise/resource-usage-source'

export interface ResourcePoolRepository {
  registerUsageSource(source: ResourceUsageSource): Promise<void>
  getUsageSource(scope: EnterpriseScope, id: string): Promise<ResourceUsageSource | null>
  insert(pool: ResourcePool): Promise<void>
  getById(scope: EnterpriseScope, id: string): Promise<ResourcePool | null>
  getRevision(scope: EnterpriseScope, revisionId: string): Promise<ResourcePoolRevision | null>
  getUsageRevision(
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<ResourceUsageRevision | null>
  /** 개정 추가와 head의 CAS를 같은 transaction에서 실행합니다. */
  saveRevision(
    scope: EnterpriseScope,
    input: {
      readonly revision: ResourcePoolRevision
      readonly expectedRevisionId: string | null
      readonly expectedGeneration: number
    },
  ): Promise<boolean>
  saveUsageRevision(scope: EnterpriseScope, revision: ResourceUsageRevision): Promise<void>
  getContractRevision(
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<CommercialContractRevision | null>
  saveContractRevision(scope: EnterpriseScope, revision: CommercialContractRevision): Promise<void>
}
