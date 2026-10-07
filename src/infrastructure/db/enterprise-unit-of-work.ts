import 'server-only'
import { sql } from 'drizzle-orm'
import type {
  EnterpriseReadPorts,
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import { DrizzleAuditLog } from './repositories/audit-log'
import { DrizzleIdempotencyStore } from './repositories/idempotency-store'
import { DrizzleEnterpriseCurrentAccessReader } from './repositories/enterprise-current-access-reader'
import type { PlatformDatabase } from './repositories/platform-database'
import { DrizzleBusinessServiceRepository } from './repositories/business-service-repository'
import { DrizzleDecisionCaseRepository } from './repositories/decision-case-repository'
import { DrizzleEnterpriseEvaluationRepository } from './repositories/enterprise-evaluation-repository'
import { DrizzleEnterpriseFixedReferenceReader } from './repositories/enterprise-fixed-reference-reader'
import { DrizzleEnterpriseMeasurementRepository } from './repositories/enterprise-measurement-repository'
import { DrizzleCostLedgerRepository } from './repositories/tca-ledger-repository'

/** 평가 입력·결과·감사·멱등 완료를 같은 쓰기 snapshot에서 처리한다. */
export class DrizzleEnterpriseUnitOfWork implements EnterpriseUnitOfWork {
  constructor(private readonly database: PlatformDatabase) {}

  readSnapshot<T>(work: (tx: EnterpriseReadPorts) => Promise<T>): Promise<T> {
    return this.database.transaction(async (transaction) => {
      const db = transaction as unknown as PlatformDatabase
      await db.execute(sql`set transaction isolation level repeatable read read only`)
      const access = new DrizzleEnterpriseCurrentAccessReader(db)
      const services = new DrizzleBusinessServiceRepository(db)
      const cases = new DrizzleDecisionCaseRepository(db)
      const evaluations = new DrizzleEnterpriseEvaluationRepository(db)
      const measurements = new DrizzleEnterpriseMeasurementRepository(db)
      const costLedgers = new DrizzleCostLedgerRepository(db)
      return work({
        costLedgers: {
          getLedger: costLedgers.getLedger.bind(costLedgers),
          getBoundaryRevision: costLedgers.getBoundaryRevision.bind(costLedgers),
          getCostLineRevision: costLedgers.getCostLineRevision.bind(costLedgers),
          getLedgerRevision: costLedgers.getLedgerRevision.bind(costLedgers),
        },
        fixedReferences: new DrizzleEnterpriseFixedReferenceReader(db),
        measurements: {
          getOutcomeDefinition: measurements.getOutcomeDefinition.bind(measurements),
          getRequirement: measurements.getRequirement.bind(measurements),
          getImport: measurements.getImport.bind(measurements),
          getDatasetRevision: measurements.getDatasetRevision.bind(measurements),
          currentDataset: measurements.currentDataset.bind(measurements),
        },
        cases: {
          list: cases.list.bind(cases),
          getById: cases.getById.bind(cases),
          getRevision: cases.getRevision.bind(cases),
          listRevisions: cases.listRevisions.bind(cases),
          getAlternativeRevision: cases.getAlternativeRevision.bind(cases),
          listAlternativeRevisions: cases.listAlternativeRevisions.bind(cases),
        },
        evaluations: {
          getById: evaluations.getById.bind(evaluations),
          listByCaseRevision: evaluations.listByCaseRevision.bind(evaluations),
          getDecisionRecord: evaluations.getDecisionRecord.bind(evaluations),
          getCurrentDecisionRecord: evaluations.getCurrentDecisionRecord.bind(evaluations),
        },
        currentAccess: { requireReadAccess: (request) => access.requireReadAccess(request) },
        services: {
          getById: services.getById.bind(services),
          list: services.list.bind(services),
          getRevision: services.getRevision.bind(services),
          listRevisions: services.listRevisions.bind(services),
          getProjectWorkload: services.getProjectWorkload.bind(services),
          getWorkloadBindings: services.getWorkloadBindings.bind(services),
          getWorkloadBindingRevision: services.getWorkloadBindingRevision.bind(services),
          listWorkloadBindingRevisions: services.listWorkloadBindingRevisions.bind(services),
        },
      })
    })
  }

  writeSnapshot<T>(work: (tx: EnterpriseTransactionalPorts) => Promise<T>): Promise<T> {
    return this.database.transaction(async (transaction) => {
      const db = transaction as unknown as PlatformDatabase
      await db.execute(sql`set transaction isolation level repeatable read read write`)
      return work({
        costLedgers: new DrizzleCostLedgerRepository(db, true),
        currentAccess: new DrizzleEnterpriseCurrentAccessReader(db, true),
        services: new DrizzleBusinessServiceRepository(db, true),
        cases: new DrizzleDecisionCaseRepository(db, true),
        fixedReferences: new DrizzleEnterpriseFixedReferenceReader(db),
        measurements: new DrizzleEnterpriseMeasurementRepository(db, true),
        evaluations: new DrizzleEnterpriseEvaluationRepository(db, true),
        audit: new DrizzleAuditLog(db),
        idempotency: new DrizzleIdempotencyStore(db),
      })
    })
  }

  run<T>(work: (tx: EnterpriseTransactionalPorts) => Promise<T>): Promise<T> {
    return this.writeSnapshot(work)
  }
}
