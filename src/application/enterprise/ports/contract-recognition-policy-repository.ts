import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { CommercialContractRevision } from '@/domain/enterprise/commercial-contract'
import type { ContractTransitionRecognitionRevision } from '@/domain/enterprise/contract-transition-timeline'

export interface ContractRecognitionPolicyRepository {
  getRevision(
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<ContractTransitionRecognitionRevision | null>
  /** The corresponding contract revision and policy are committed in the same transaction. */
  insert(
    policy: ContractTransitionRecognitionRevision,
    contract: CommercialContractRevision,
  ): Promise<void>
}
