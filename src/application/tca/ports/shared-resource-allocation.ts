import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { FixedSharedResourceAllocation } from '@/domain/tca/shared-resource-allocation'
import type { ResourcePoolRepository } from '@/application/enterprise/ports/resource-pool-repository'
import type { ResourceAllocationRepository } from '@/application/enterprise/ports/resource-allocation-repository'
import type { BusinessServiceRepository } from '@/application/enterprise/ports/business-service-repository'

/** 공통 UoW가 이미 노출하는 읽기 전용 포트만 사용한다. */
export interface SharedResourceAllocationReadPorts {
  readonly resources: Pick<ResourcePoolRepository, 'getRevision'>
  readonly allocations: Pick<ResourceAllocationRepository, 'getAllocationRevision'>
  readonly services: Pick<BusinessServiceRepository, 'getRevision'>
}
export interface SharedResourceAllocationReader {
  read(
    scope: EnterpriseScope,
    allocationRevisionId: string,
  ): Promise<FixedSharedResourceAllocation | null>
}
