import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { BusinessService } from '@/domain/enterprise/business-service'
import type { ResourceAllocationRevision } from '@/domain/enterprise/resource-allocation-revision'

export interface ResourceAllocationRepository {
  insertAllocation(
    identity: BusinessService,
    source: { readonly poolRevisionId: string; readonly sourceCostLineId: string },
  ): Promise<void>
  getAllocationRevision(
    scope: EnterpriseScope,
    id: string,
  ): Promise<ResourceAllocationRevision | null>
  saveAllocationRevision(
    scope: EnterpriseScope,
    input: {
      readonly revision: ResourceAllocationRevision
      readonly expectedRevisionId: string | null
      readonly expectedGeneration: number
    },
  ): Promise<boolean>
}
