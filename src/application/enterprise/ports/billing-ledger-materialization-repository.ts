import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { BillingLedgerMaterialization } from '@/domain/enterprise/billing-ledger-materialization'
import type { CostLedgerRevision } from '@/domain/tca/cost-ledger'
import type { CostLineRevision } from '@/domain/tca/cost-line'
export interface BillingLedgerMaterializationRepository {
  insert(value: BillingLedgerMaterialization): Promise<void>
  getByLedgerRevision(
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<BillingLedgerMaterialization | null>
  verifyLedger(value: CostLedgerRevision): Promise<void>
  verifyLine(value: CostLineRevision): Promise<void>
}
