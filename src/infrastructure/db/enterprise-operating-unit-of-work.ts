import 'server-only'
import { sql } from 'drizzle-orm'
import type {
  OperatingReadPorts,
  OperatingTransactionalPorts,
  OperatingUnitOfWork,
} from '@/application/enterprise/ports/operating-unit-of-work'
import type { OperatingExecutionReader } from '@/application/enterprise/ports/operating-repository'
import type { PlatformDatabase } from './repositories/platform-database'
import { DrizzleEnterpriseOperatingRepository } from './repositories/enterprise-operating-repository'
import {
  createEnterpriseReadPorts,
  createEnterpriseTransactionalPorts,
} from './enterprise-unit-of-work'

/** 모든 원천과 감사·멱등을 부모 transaction에 결합한다. 실행 증거 reader는 별도 승인 연동이다. */
export class DrizzleEnterpriseOperatingUnitOfWork implements OperatingUnitOfWork {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly now: () => string = () => new Date().toISOString(),
    private readonly executions: OperatingExecutionReader | null = null,
  ) {}
  readSnapshot<T>(work: (tx: OperatingReadPorts) => Promise<T>): Promise<T> {
    return this.database.transaction(async (transaction) => {
      const db = transaction as unknown as PlatformDatabase
      await db.execute(sql`set transaction isolation level repeatable read read only`)
      const common = createEnterpriseReadPorts(db)
      const repo = new DrizzleEnterpriseOperatingRepository(
        db,
        false,
        common,
        this.now,
        this.executions,
      )
      return work({
        ...common,
        operations: {
          getById: repo.getById.bind(repo),
          getRevision: repo.getRevision.bind(repo),
          list: repo.list.bind(repo),
          listRevisions: repo.listRevisions.bind(repo),
          validateSources: repo.validateSources.bind(repo),
        },
      })
    })
  }
  writeSnapshot<T>(work: (tx: OperatingTransactionalPorts) => Promise<T>): Promise<T> {
    return this.database.transaction(async (transaction) => {
      const db = transaction as unknown as PlatformDatabase
      await db.execute(sql`set transaction isolation level repeatable read read write`)
      const common = createEnterpriseTransactionalPorts(db)
      return work({
        ...common,
        operations: new DrizzleEnterpriseOperatingRepository(
          db,
          true,
          common,
          this.now,
          this.executions,
        ),
      })
    })
  }
  run<T>(work: (tx: OperatingTransactionalPorts) => Promise<T>): Promise<T> {
    return this.writeSnapshot(work)
  }
}
