import 'server-only'
import type { SupportChargeRepository } from '@/application/tca/ports/support-charge-repository'
import { DrizzleSupportChargeRepository } from './support-charge-repository'
import { DrizzleCostLedgerStore } from './tca-ledger-store'
import type { PlatformDatabase } from './platform-database'

/** Same-DB composition joins strict ledger storage and support-proof readers without a dependency cycle. */
export class DrizzleCostLedgerRepository extends DrizzleCostLedgerStore {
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
  }
}
