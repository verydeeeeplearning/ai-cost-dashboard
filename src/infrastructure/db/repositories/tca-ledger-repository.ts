import 'server-only'
import type { SupportChargeRepository } from '@/application/tca/ports/support-charge-repository'
import { DrizzleSupportChargeRepository } from './support-charge-repository'
import { DrizzleCostLedgerStore } from './tca-ledger-store'
import type { PlatformDatabase } from './platform-database'
import { DrizzleBillingLedgerMaterializationRepository } from './billing-ledger-materialization-repository'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type { CostLedgerRepository } from '@/application/tca/ports/cost-ledger-repository'

/** Same-DB composition joins strict ledger storage and support-proof readers without a dependency cycle. */
export class DrizzleCostLedgerRepository extends DrizzleCostLedgerStore {
  private readonly billing: DrizzleBillingLedgerMaterializationRepository
  constructor(
    database: PlatformDatabase,
    inWriteTransaction = false,
    supportProofs: Pick<SupportChargeRepository, 'findByOutputLine'> | null = null,
  ) {
    super(
      database,
      inWriteTransaction,
      supportProofs ?? new DrizzleSupportChargeRepository(database),
    )
    this.billing = new DrizzleBillingLedgerMaterializationRepository(database)
  }
  override async getCostLineRevision(scope: EnterpriseScope, id: string) {
    const v = await super.getCostLineRevision(scope, id)
    if (v) await this.billing.verifyLine(v)
    return v
  }
  override async getLedgerRevision(scope: EnterpriseScope, id: string) {
    const v = await super.getLedgerRevision(scope, id)
    if (v) await this.billing.verifyLedger(v)
    return v
  }
  override async insertCostLineRevision(v: CostLineRevision) {
    await this.billing.verifyLine(v)
    return super.insertCostLineRevision(v)
  }
  async validateEconomicEvents(ledger: import('@/domain/tca/cost-ledger').CostLedgerRevision) {
    await this.billing.validateEconomicEvents(ledger)
  }
  override async saveLedgerRevision(
    scope: EnterpriseScope,
    input: Parameters<CostLedgerRepository['saveLedgerRevision']>[1],
  ) {
    for (const line of input.revision.lines) await this.billing.verifyLine(line)
    await this.validateEconomicEvents(input.revision)
    return super.saveLedgerRevision(scope, input)
  }
}
