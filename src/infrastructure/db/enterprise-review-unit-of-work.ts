import 'server-only'
import { sql } from 'drizzle-orm'
import type {
  EnterpriseReviewReadPorts,
  EnterpriseReviewUnitOfWork,
} from '@/application/enterprise/ports/enterprise-review-reader'
import type { PlatformDatabase } from './repositories/platform-database'
import { createEnterpriseReadPorts } from './enterprise-unit-of-work'
import { DrizzleEnterpriseObservationRepository } from './repositories/enterprise-observation-repository'
import { DrizzleEnterpriseReviewReader } from './repositories/enterprise-review-reader'

/** 고정 보고·내부 자료·현재 권한을 같은 읽기 전용 snapshot에 연결한다. */
export class DrizzleEnterpriseReviewUnitOfWork implements EnterpriseReviewUnitOfWork {
  constructor(private readonly database: PlatformDatabase) {}
  readSnapshot<T>(work: (ports: EnterpriseReviewReadPorts) => Promise<T>): Promise<T> {
    return this.database.transaction(async (transaction) => {
      const db = transaction as unknown as PlatformDatabase
      await db.execute(sql`set transaction isolation level repeatable read read only`)
      const common = createEnterpriseReadPorts(db)
      const observations = new DrizzleEnterpriseObservationRepository(db)
      return work({
        currentAccess: common.currentAccess,
        enterpriseReviews: new DrizzleEnterpriseReviewReader(db, common, observations),
      })
    })
  }
}
