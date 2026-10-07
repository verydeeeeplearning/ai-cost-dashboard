import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { BusinessService } from '@/domain/enterprise/business-service'
import type { CommercialContractRevision } from '@/domain/enterprise/commercial-contract'

export interface CommercialContractRepository {
  insert(contract: BusinessService): Promise<void>
  getById(scope: EnterpriseScope, id: string): Promise<BusinessService | null>
  getRevision(
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<CommercialContractRevision | null>
  saveRevision(
    scope: EnterpriseScope,
    input: {
      readonly revision: CommercialContractRevision
      readonly expectedRevisionId: string | null
      readonly expectedGeneration: number
    },
  ): Promise<boolean>
}
