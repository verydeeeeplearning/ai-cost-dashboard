import type {
  IdempotencyRecord,
  IdempotencyStore,
} from '@/application/platform/ports/idempotency-store'
import type { NewAuditEvent } from '@/application/platform/ports/audit-log'
import type { OrganizationScopedRepository } from '@/application/platform/ports/repositories'
import type { TransactionalPorts, UnitOfWork } from '@/application/platform/ports/unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'

export class FakeIdempotencyStore implements IdempotencyStore {
  private records = new Map<string, IdempotencyRecord>()

  private identity(actorUserId: string, key: string): string {
    return `${actorUserId}:${key}`
  }

  seed(record: IdempotencyRecord): void {
    this.records.set(this.identity(record.actorUserId, record.key), record)
  }

  get(actorUserId: string, key: string): IdempotencyRecord | null {
    return this.records.get(this.identity(actorUserId, key)) ?? null
  }

  async reserve(record: IdempotencyRecord, now: Date): Promise<IdempotencyRecord | null> {
    const previous = this.get(record.actorUserId, record.key)
    if (previous !== null && now.getTime() < previous.expiresAt.getTime()) return previous
    this.seed(record)
    return null
  }

  async takeOver(record: IdempotencyRecord, staleBefore: Date): Promise<boolean> {
    const previous = this.get(record.actorUserId, record.key)
    if (
      previous === null ||
      previous.status !== 'in_progress' ||
      previous.route !== record.route ||
      previous.requestHash !== record.requestHash ||
      previous.createdAt.getTime() >= staleBefore.getTime()
    ) {
      return false
    }
    this.seed(record)
    return true
  }

  async complete(
    actorUserId: string,
    key: string,
    claimedAt: Date,
    status: number,
    body: unknown,
  ): Promise<boolean> {
    const previous = this.get(actorUserId, key)
    if (
      previous === null ||
      previous.status !== 'in_progress' ||
      previous.createdAt.getTime() !== claimedAt.getTime()
    ) {
      return false
    }
    this.seed({ ...previous, status: 'completed', responseStatus: status, responseBody: body })
    return true
  }

  async release(actorUserId: string, key: string, claimedAt: Date): Promise<void> {
    const previous = this.get(actorUserId, key)
    if (
      previous?.status === 'in_progress' &&
      previous.createdAt.getTime() === claimedAt.getTime()
    ) {
      this.records.delete(this.identity(actorUserId, key))
    }
  }
}

export class FakeOrganizationRepository<
  T extends { readonly id: string; readonly organizationId: string },
> implements OrganizationScopedRepository<T> {
  constructor(private readonly rows: readonly T[]) {}

  async findInOrganizations(id: string, organizationIds: readonly string[]): Promise<T | null> {
    return (
      this.rows.find((row) => row.id === id && organizationIds.includes(row.organizationId)) ?? null
    )
  }
}

export class FakeUnitOfWork implements UnitOfWork {
  runs = 0
  readonly auditEvents: NewAuditEvent[] = []

  constructor(private readonly idempotency: FakeIdempotencyStore) {}

  async run<T>(work: (tx: TransactionalPorts) => Promise<T>): Promise<T> {
    this.runs += 1
    const completions: Parameters<IdempotencyStore['complete']>[] = []
    const events: NewAuditEvent[] = []
    const result = await work({
      idempotency: {
        complete: async (...args) => {
          completions.push(args)
          return true
        },
      },
      audit: {
        append: async (event) => {
          events.push(event)
        },
      },
    })
    for (const args of completions) {
      if (!(await this.idempotency.complete(...args))) {
        throw new PlatformError('IDEMPOTENCY_KEY_IN_PROGRESS')
      }
    }
    this.auditEvents.push(...events)
    return result
  }
}

export function createPlatformFakes() {
  const idempotency = new FakeIdempotencyStore()
  return { idempotency, unitOfWork: new FakeUnitOfWork(idempotency) }
}
