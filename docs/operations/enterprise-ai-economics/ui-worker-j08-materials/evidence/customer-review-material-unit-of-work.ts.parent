import 'server-only'
import { sql } from 'drizzle-orm'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  CustomerReviewMaterialReadPorts,
  CustomerReviewMaterialWritePorts,
  CustomerReviewMaterialUnitOfWork,
} from '@/application/enterprise/ports/customer-review-material-unit-of-work'
import type { EnterpriseCapabilities } from '@/application/enterprise/capabilities'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { createEnterpriseReadPorts } from './enterprise-unit-of-work'
import { createObservationTransactionalPorts } from './enterprise-observation-unit-of-work'
import { DrizzleEnterpriseObservationRepository } from './repositories/enterprise-observation-repository'
import { DrizzleCustomerReviewRepository } from './repositories/customer-review-repository'
import { DrizzleCustomerReviewPublicAccess } from './repositories/customer-review-public-access'
import { DrizzleCustomerReviewMaterialResolver } from './repositories/customer-review-material-resolver'
import { DrizzleCustomerReviewMaterialRepository } from './repositories/customer-review-material-repository'
import { DrizzleCustomerReviewNativeDispatcher } from './repositories/customer-review-native-dispatcher'
import type { PlatformDatabase } from './repositories/platform-database'
import { classifyDatabaseError } from './errors'
export class DrizzleCustomerReviewMaterialUnitOfWork implements CustomerReviewMaterialUnitOfWork {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly capabilities: EnterpriseCapabilities = enterpriseCapabilities(),
  ) {}
  private reads(db: PlatformDatabase): CustomerReviewMaterialReadPorts {
    const common = createEnterpriseReadPorts(db),
      observations = new DrizzleEnterpriseObservationRepository(db),
      materialResolver = new DrizzleCustomerReviewMaterialResolver(db, common, observations),
      reviewMaterials = new DrizzleCustomerReviewMaterialRepository(db, false, materialResolver),
      dispatcher = new DrizzleCustomerReviewNativeDispatcher(db, common, reviewMaterials)
    return {
      currentAccess: common.currentAccess,
      customerReviews: new DrizzleCustomerReviewRepository(db),
      publicReferences: new DrizzleCustomerReviewPublicAccess(db),
      reviewMaterials: {
        getHead: reviewMaterials.getHead.bind(reviewMaterials),
        getRevision: reviewMaterials.getRevision.bind(reviewMaterials),
        getEvaluationLink: reviewMaterials.getEvaluationLink.bind(reviewMaterials),
      },
      materialResolver,
      evaluationDispatcher: { readFixed: dispatcher.readFixed.bind(dispatcher) },
    }
  }
  readSnapshot<T>(work: (tx: CustomerReviewMaterialReadPorts) => Promise<T>) {
    return this.database.transaction(async (raw) => {
      const db = raw as unknown as PlatformDatabase
      await db.execute(sql`set transaction isolation level repeatable read read only`)
      return work(this.reads(db))
    })
  }
  async run<T>(work: (tx: CustomerReviewMaterialWritePorts) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++)
      try {
        return await this.database.transaction(async (raw) => {
          const db = raw as unknown as PlatformDatabase
          await db.execute(sql`set transaction isolation level repeatable read read write`)
          const common = createObservationTransactionalPorts(db),
            materialResolver = new DrizzleCustomerReviewMaterialResolver(
              db,
              common,
              common.observations,
            ),
            reviewMaterials = new DrizzleCustomerReviewMaterialRepository(
              db,
              true,
              materialResolver,
            )
          return work({
            currentAccess: common.currentAccess,
            customerReviews: new DrizzleCustomerReviewRepository(db, true),
            publicReferences: new DrizzleCustomerReviewPublicAccess(db),
            reviewMaterials,
            materialResolver,
            evaluationDispatcher: new DrizzleCustomerReviewNativeDispatcher(
              db,
              common,
              reviewMaterials,
              common,
              this.capabilities,
            ),
            materialAudit: {
              append: async (event) => {
                try {
                  if (event.actor.kind !== 'user') throw new Error('actor')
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
                      beforeRevisionId: event.beforeRevisionId,
                      afterRevisionId: event.afterRevisionId,
                      details: event.details,
                    },
                    common.audit,
                  )
                } catch {
                  throw new PlatformError('INTEGRITY_VIOLATION')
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
