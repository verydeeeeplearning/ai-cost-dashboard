import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import { DrizzleAuditLog } from './repositories/audit-log'
import { DrizzleIdempotencyStore } from './repositories/idempotency-store'
import { DrizzleInvitationRepository } from './repositories/invitation-repository'
import { DrizzleMembershipRepository } from './repositories/membership-repository'
import { DrizzleOrganizationRepository } from './repositories/organization-repository'
import { DrizzleOrganizationUsageRepository } from './repositories/organization-usage-repository'
import { DrizzlePlatformRoleRepository } from './repositories/platform-role-repository'
import { DrizzleUserRepository } from './repositories/user-repository'
import { DrizzleWebhookEventStore } from './repositories/webhook-event-store'
import type { PlatformDatabase } from './repositories/platform-database'

/** 한 업무의 조직 변경, 감사 기록, 멱등 완료를 같은 DB 트랜잭션에 묶는다. */
export class DrizzleUnitOfWork implements UnitOfWork<IdentityTransactionalPorts> {
  constructor(private readonly database: PlatformDatabase) {}

  run<T>(work: (tx: IdentityTransactionalPorts) => Promise<T>): Promise<T> {
    return this.database.transaction(async (transaction) => {
      const db = transaction as unknown as PlatformDatabase
      return work({
        webhookEvents: new DrizzleWebhookEventStore(db),
        users: new DrizzleUserRepository(db),
        organizations: new DrizzleOrganizationRepository(db, true),
        memberships: new DrizzleMembershipRepository(db),
        invitations: new DrizzleInvitationRepository(db),
        platformRoles: new DrizzlePlatformRoleRepository(db),
        usage: new DrizzleOrganizationUsageRepository(db),
        audit: new DrizzleAuditLog(db),
        idempotency: new DrizzleIdempotencyStore(db),
      })
    })
  }
}
