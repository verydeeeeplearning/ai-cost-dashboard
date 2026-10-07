import 'server-only'
import { sql } from 'drizzle-orm'
import type {
  WorkloadMappingReadPorts,
  WorkloadMappingTransactionalPorts,
  WorkloadMappingUnitOfWork,
} from '@/application/enterprise/ports/workload-mapping-unit-of-work'
import type { PlatformDatabase } from './repositories/platform-database'
import { DrizzleWorkloadMappingRepository } from './repositories/workload-mapping-repository'
import { DrizzleWorkloadSplitPolicyRepository } from './repositories/workload-split-policy-repository'
import {
  createEnterpriseReadPorts,
  createEnterpriseTransactionalPorts,
} from './enterprise-unit-of-work'

/** 등록·분할과 공통 원천 조회·감사·멱등을 같은 트랜잭션에 결합한다. */
export class DrizzleWorkloadMappingUnitOfWork implements WorkloadMappingUnitOfWork {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}
  readSnapshot<T>(work: (tx: WorkloadMappingReadPorts) => Promise<T>): Promise<T> {
    return this.database.transaction(async (transaction) => {
      const db = transaction as unknown as PlatformDatabase
      await db.execute(sql`set transaction isolation level repeatable read read only`)
      const common = createEnterpriseReadPorts(db)
      const mappings = new DrizzleWorkloadMappingRepository(db, false, common, this.now)
      const policies = new DrizzleWorkloadSplitPolicyRepository(db, false, common.services)
      return work({
        ...common,
        workloadMappings: {
          readScenarioSource: mappings.readScenarioSource.bind(mappings),
          getRegistration: mappings.getRegistration.bind(mappings),
          getBinding: mappings.getBinding.bind(mappings),
          validateEvidence: mappings.validateEvidence.bind(mappings),
        },
        splitPolicies: {
          getById: policies.getById.bind(policies),
          getRevision: policies.getRevision.bind(policies),
          listRevisions: policies.listRevisions.bind(policies),
        },
      })
    })
  }
  writeSnapshot<T>(work: (tx: WorkloadMappingTransactionalPorts) => Promise<T>): Promise<T> {
    return this.database.transaction(async (transaction) => {
      const db = transaction as unknown as PlatformDatabase
      await db.execute(sql`set transaction isolation level repeatable read read write`)
      const common = createEnterpriseTransactionalPorts(db)
      return work({
        ...common,
        workloadMappings: new DrizzleWorkloadMappingRepository(db, true, common, this.now),
        splitPolicies: new DrizzleWorkloadSplitPolicyRepository(db, true, common.services),
      })
    })
  }
  run<T>(work: (tx: WorkloadMappingTransactionalPorts) => Promise<T>): Promise<T> {
    return this.writeSnapshot(work)
  }
}
