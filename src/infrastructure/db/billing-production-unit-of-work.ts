import 'server-only'
import { sql } from 'drizzle-orm'
import type {
  BillingProductionUnitOfWork,
  BillingProductionReadPorts,
  BillingProductionTransactionalPorts,
} from '@/application/enterprise/ports/billing-production-unit-of-work'
import type { EnterpriseCurrentAccessRequest } from '@/application/enterprise/ports/current-access-reader'
import type { BillingScopeSelection } from '@/application/enterprise/ports/billing-scope-reader'
import { createPlatformTransactionalPorts } from './unit-of-work'
import { createEnterpriseReadPorts } from './enterprise-unit-of-work'
import { createObservationTransactionalPorts } from './enterprise-observation-unit-of-work'
import { DrizzleBillingScopeMappingRepository } from './repositories/billing-scope-mapping-repository'
import { DrizzleBillingScopeProjectionReader } from './repositories/billing-scope-projection-reader'
import { DrizzleBillingScopeReader } from './repositories/billing-scope-reader'
import { DrizzleEnterpriseObservationRepository } from './repositories/enterprise-observation-repository'
import type { PlatformDatabase } from './repositories/platform-database'
import { classifyDatabaseError } from './errors'
import { DrizzleBillingLedgerMaterializationRepository } from './repositories/billing-ledger-materialization-repository'
/** 모든 source/mapping/청구 preview/idempotency/감사 adapter를 같은 부모 transaction에 묶는다. */
export class DrizzleBillingProductionUnitOfWork implements BillingProductionUnitOfWork {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}
  private reads(db: PlatformDatabase): BillingProductionReadPorts {
    const common = createEnterpriseReadPorts(db),
      mappings = new DrizzleBillingScopeMappingRepository(db, false, common, this.now),
      observations = new DrizzleEnterpriseObservationRepository(db, false),
      projection = new DrizzleBillingScopeProjectionReader(mappings, common, observations, this.now)
    return {
      ...common,
      billingMappings: mappings,
      billingLedgerMaterializations: new DrizzleBillingLedgerMaterializationRepository(db),
      billingScope: new DrizzleBillingScopeReader(db, projection),
    }
  }
  readSnapshot<T>(work: (tx: BillingProductionReadPorts) => Promise<T>): Promise<T> {
    return this.retry(() =>
      this.database.transaction(async (transaction) => {
        const db = transaction as unknown as PlatformDatabase
        await db.execute(sql`set transaction isolation level repeatable read read only`)
        return work(this.reads(db))
      }),
    )
  }
  run<T>(work: (tx: BillingProductionTransactionalPorts) => Promise<T>): Promise<T> {
    return this.retry(() =>
      this.database.transaction(async (transaction) => {
        const db = transaction as unknown as PlatformDatabase
        await db.execute(sql`set transaction isolation level repeatable read read write`)
        const enterprise = createObservationTransactionalPorts(db),
          platform = createPlatformTransactionalPorts(db)
        const mappings = new DrizzleBillingScopeMappingRepository(db, true, enterprise, this.now)
        const projection = new DrizzleBillingScopeProjectionReader(
          mappings,
          enterprise,
          enterprise.observations,
          this.now,
        )
        return work({
          ...enterprise,
          ...platform,
          billingMappings: mappings,
          billingScope: new DrizzleBillingScopeReader(db, projection, true),
          billingLedgerMaterializations: new DrizzleBillingLedgerMaterializationRepository(
            db,
            true,
          ),
        })
      }),
    )
  }
  async revalidateReadAccess(
    request: EnterpriseCurrentAccessRequest,
    selection: BillingScopeSelection,
  ) {
    await this.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(request)
      await tx.billingScope.read(selection, {
        actor: request.actor,
        requestId: 'billing-fresh-access',
        now: new Date(this.now()),
      })
    })
  }
  private async retry<T>(work: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await work()
      } catch (error) {
        if (attempt >= 2 || classifyDatabaseError(error).kind !== 'retryable_conflict') throw error
      }
    }
  }
}
