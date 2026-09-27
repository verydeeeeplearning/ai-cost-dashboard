import { PlatformError } from '@/application/platform/platform-errors'
import type { AuditListQuery } from '@/application/platform/ports/audit-log'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { AuditAction } from '@/domain/platform/audit/audit-action'
import type { AuditEvent } from '@/domain/platform/audit/audit-event'
import { requireOrganization } from './require-organization'

export interface AuditEventView {
  readonly id: string
  readonly action: AuditAction
  readonly actor:
    | {
        readonly kind: 'user'
        readonly user: { readonly id: string; readonly displayName: string | null }
      }
    | { readonly kind: 'system'; readonly source: string }
  readonly target: { readonly type: string; readonly id: string; readonly label: string | null }
  readonly beforeRevisionId: string | null
  readonly afterRevisionId: string | null
  readonly reason: string | null
  readonly details: Readonly<Record<string, unknown>>
  readonly requestId: string
  readonly occurredAt: string
  readonly origin: 'audit'
}

/** U21: 3단계에서는 감사 기록만 반환한다. 개정본과 계산 실행 기록은 5단계에 합친다. */
export class ListAuditEvents {
  constructor(private readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>) {}

  async execute(
    context: RequestContext,
    organizationId: string,
    query: AuditListQuery,
  ): Promise<readonly AuditEventView[]> {
    if (
      !Number.isInteger(query.limit) ||
      query.limit < 1 ||
      query.limit > 100 ||
      (query.from !== undefined && query.to !== undefined && query.from > query.to)
    ) {
      throw new PlatformError('VALIDATION_FAILED')
    }
    return this.unitOfWork.run(async (tx) => {
      await requireOrganization(tx, context, organizationId, 'audit.read')
      const events = await tx.audit.list(organizationId, query)
      return Promise.all(
        events.map(async (event): Promise<AuditEventView> => {
          const actor: AuditEventView['actor'] =
            event.actor.kind === 'user'
              ? {
                  kind: 'user',
                  user: {
                    id: event.actor.userId,
                    displayName: (await tx.users.findById(event.actor.userId))?.displayName ?? null,
                  },
                }
              : { kind: 'system', source: event.actor.source }
          return {
            id: String(event.id),
            action: event.action,
            actor,
            target: { ...event.target, label: await targetLabel(tx, organizationId, event) },
            beforeRevisionId: event.beforeRevisionId,
            afterRevisionId: event.afterRevisionId,
            reason: event.reason,
            details: event.details,
            requestId: event.requestId,
            occurredAt: event.occurredAt.toISOString(),
            origin: 'audit',
          }
        }),
      )
    })
  }
}

async function targetLabel(
  tx: IdentityTransactionalPorts,
  organizationId: string,
  event: AuditEvent,
): Promise<string | null> {
  switch (event.target.type) {
    case 'organization':
      return (
        (await tx.organizations.findInOrganizations(event.target.id, [organizationId]))?.name ??
        null
      )
    case 'invitation':
      return (
        (await tx.invitations.findInOrganizations(event.target.id, [organizationId]))?.email ?? null
      )
    case 'membership': {
      const userId = event.target.id.split(':').at(-1)
      return userId === undefined ? null : ((await tx.users.findById(userId))?.displayName ?? null)
    }
    case 'user':
      return (await tx.users.findById(event.target.id))?.displayName ?? null
    default:
      return null
  }
}
