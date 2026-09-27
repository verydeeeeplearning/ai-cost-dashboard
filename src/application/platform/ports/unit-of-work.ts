import type { AuditLog, AuditReader } from './audit-log'
import type { IdempotencyStore } from './idempotency-store'
import type { WebhookEventStore } from './webhook-event-store'
import type {
  InvitationRepository,
  MembershipRepository,
  OrganizationRepository,
  OrganizationUsageRepository,
  PlatformRoleRepository,
  UserRepository,
} from './repositories'

/** 업무 변경과 성공 응답의 멱등 기록을 같은 트랜잭션에 묶는 포트다. */
export interface TransactionalPorts {
  readonly idempotency: Pick<IdempotencyStore, 'complete'>
  readonly audit: AuditLog
}

export interface IdentityTransactionalPorts extends TransactionalPorts {
  readonly webhookEvents: WebhookEventStore
  readonly audit: AuditLog & AuditReader
  readonly users: UserRepository
  readonly organizations: OrganizationRepository
  readonly memberships: MembershipRepository
  readonly invitations: InvitationRepository
  readonly platformRoles: PlatformRoleRepository
  readonly usage: OrganizationUsageRepository
}

export interface UnitOfWork<TPorts extends TransactionalPorts = TransactionalPorts> {
  run<T>(work: (tx: TPorts) => Promise<T>): Promise<T>
}
