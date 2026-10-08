import 'server-only'
import { sql } from 'drizzle-orm'
import { classifyDatabaseError } from './errors'
import type {
  EnterpriseReviewExportReadPorts,
  EnterpriseReviewExportWritePorts,
  EnterpriseReviewExportUnitOfWork,
} from '@/application/enterprise/ports/enterprise-review-export'
import {
  createEnterpriseReadPorts,
  createEnterpriseTransactionalPorts,
} from './enterprise-unit-of-work'
import { DrizzleEnterpriseObservationRepository } from './repositories/enterprise-observation-repository'
import { DrizzleEnterpriseReviewReader } from './repositories/enterprise-review-reader'
import { DrizzleEnterpriseReviewExportRepository } from './repositories/enterprise-review-export-repository'
import { DrizzleEnterpriseReviewShareRepository } from './repositories/enterprise-review-share-repository'
import type { PlatformDatabase } from './repositories/platform-database'

/** 외부 렌더링과 분리한 receipt·artifact·감사·멱등의 동일 transaction 조립이다. */
export class DrizzleEnterpriseReviewExportUnitOfWork implements EnterpriseReviewExportUnitOfWork {
  constructor(private readonly database: PlatformDatabase) {}
  readSnapshot<T>(work: (ports: EnterpriseReviewExportReadPorts) => Promise<T>): Promise<T> {
    return this.database.transaction(async (transaction) => {
      const db = transaction as unknown as PlatformDatabase
      await db.execute(sql`set transaction isolation level repeatable read read only`)
      const common = createEnterpriseReadPorts(db),
        reader = new DrizzleEnterpriseReviewReader(
          db,
          common,
          new DrizzleEnterpriseObservationRepository(db),
        )
      const repository = new DrizzleEnterpriseReviewExportRepository(db, false, reader)
      const shares = new DrizzleEnterpriseReviewShareRepository(db)
      return work({
        currentAccess: common.currentAccess,
        enterpriseReviews: reader,
        reviewExports: {
          getById: repository.getById.bind(repository),
          getByCommand: repository.getByCommand.bind(repository),
        },
        reviewShares: {
          getById: shares.getById.bind(shares),
          getByCommand: shares.getByCommand.bind(shares),
        },
      })
    })
  }
  async writeSnapshot<T>(
    work: (ports: EnterpriseReviewExportWritePorts) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.database.transaction(async (transaction) => {
          const db = transaction as unknown as PlatformDatabase
          await db.execute(sql`set transaction isolation level repeatable read read write`)
          const common = createEnterpriseTransactionalPorts(db),
            reader = new DrizzleEnterpriseReviewReader(
              db,
              common,
              new DrizzleEnterpriseObservationRepository(db),
            )
          return work({
            currentAccess: common.currentAccess,
            enterpriseReviews: reader,
            reviewExports: new DrizzleEnterpriseReviewExportRepository(db, true, reader),
            reviewShares: new DrizzleEnterpriseReviewShareRepository(db, true),
            audit: common.audit,
            idempotency: common.idempotency,
          })
        })
      } catch (error) {
        // Rendering is completed before this UoW. Retrying reopens the entire DB snapshot,
        // including authorization, business writes, audit and idempotency completion.
        const conflict = classifyDatabaseError(error)
        if (attempt >= 2 || conflict.kind !== 'retryable_conflict' || conflict.code !== '40001')
          throw error
      }
    }
  }
  run<T>(work: (ports: EnterpriseReviewExportWritePorts) => Promise<T>): Promise<T> {
    return this.writeSnapshot(work)
  }
}
