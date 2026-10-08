import 'server-only'
import { sql } from 'drizzle-orm'
import type {
  EnterpriseCustomerReviewUnitOfWork,
  EnterpriseCustomerReviewReadPorts,
  EnterpriseCustomerReviewWritePorts,
} from '@/application/enterprise/ports/customer-review-unit-of-work'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  createEnterpriseReadPorts,
  createEnterpriseTransactionalPorts,
} from './enterprise-unit-of-work'
import { DrizzleCustomerReviewRepository } from './repositories/customer-review-repository'
import { DrizzleCustomerReviewPublicAccess } from './repositories/customer-review-public-access'
import type { PlatformDatabase } from './repositories/platform-database'
import { classifyDatabaseError } from './errors'

export class DrizzleCustomerReviewUnitOfWork implements EnterpriseCustomerReviewUnitOfWork {
  constructor(private readonly database: PlatformDatabase) {}
  readSnapshot<T>(work: (tx: EnterpriseCustomerReviewReadPorts) => Promise<T>): Promise<T> {
    return this.database.transaction(async (raw) => {
      const db = raw as unknown as PlatformDatabase
      await db.execute(sql`set transaction isolation level repeatable read read only`)
      return work({
        currentAccess: createEnterpriseReadPorts(db).currentAccess,
        customerReviews: new DrizzleCustomerReviewRepository(db),
        publicReferences: new DrizzleCustomerReviewPublicAccess(db),
      })
    })
  }
  async run<T>(work: (tx: EnterpriseCustomerReviewWritePorts) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.database.transaction(async (raw) => {
          const db = raw as unknown as PlatformDatabase
          await db.execute(sql`set transaction isolation level repeatable read read write`)
          const common = createEnterpriseTransactionalPorts(db)
          return work({
            currentAccess: common.currentAccess,
            customerReviews: new DrizzleCustomerReviewRepository(db, true),
            publicReferences: new DrizzleCustomerReviewPublicAccess(db),
            customerReviewAudit: {
              append: async (event) => {
                if (event.actor.kind !== 'user') throw new PlatformError('INTEGRITY_VIOLATION')
                try {
                  await recordAuditEvent(
                    {
                      actor: {
                        kind: 'user',
                        userId: event.actor.userId,
                        verifiedEmail: null,
                        memberships: [],
                        platformRoles: [],
                      },
                      requestId: event.requestId,
                      now: event.occurredAt,
                    },
                    {
                      organizationId: event.organizationId,
                      action: event.action,
                      targetId: event.target.id,
                      details: event.details,
                      beforeRevisionId: event.beforeRevisionId,
                      afterRevisionId: event.afterRevisionId,
                    },
                    common.audit,
                  )
                } catch {
                  throw new PlatformError(
                    'INTEGRITY_VIOLATION',
                    '고객 입력서와 감사는 함께 저장되어야 합니다.',
                  )
                }
              },
            },
          })
        })
      } catch (error) {
        const failure = classifyDatabaseError(error)
        if (
          attempt >= 2 ||
          failure.kind !== 'retryable_conflict' ||
          !['40001', '40P01'].includes(failure.code ?? '')
        )
          throw error
      }
    }
  }
}
