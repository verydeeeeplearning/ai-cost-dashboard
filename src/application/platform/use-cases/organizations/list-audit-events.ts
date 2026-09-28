import { PlatformError } from '@/application/platform/platform-errors'
import type { AuditListQuery } from '@/application/platform/ports/audit-log'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { AuditEvent } from '@/domain/platform/audit/audit-event'
import type { ActivityRecord } from '@/application/platform/ports/activity-reader'
import type { AuditEventView } from '@/application/platform/dtos/activity'
import type { ProjectTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import { requireOrganization } from './require-organization'

export type { AuditEventView } from '@/application/platform/dtos/activity'

/** U21: 감사·개정·계산의 합친 목록에 현재 대상 이름과 행위자 표시 이름을 채운다. */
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
      const events: readonly ActivityRecord[] =
        tx.activities === undefined
          ? (query.group === 'calculation' ? [] : await tx.audit.list(organizationId, query)).map(
              (event) => ({
                ...event,
                id: String(event.id),
                occurredAt: event.occurredAt.toISOString(),
                origin: 'audit' as const,
              }),
            )
          : await tx.activities.list(organizationId, query)
      return Promise.all(
        events.map(async (event): Promise<AuditEventView> => {
          const user =
            event.actor.kind === 'user' ? await tx.users.findById(event.actor.userId) : null
          const actor: AuditEventView['actor'] =
            event.actor.kind === 'user'
              ? {
                  kind: 'user',
                  user: {
                    id: event.actor.userId,
                    displayName: user?.displayName ?? null,
                    isDeleted: user === null || user.deletedAt !== null,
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
            occurredAt: event.occurredAt,
            origin: event.origin,
          }
        }),
      )
    })
  }
}

async function targetLabel(
  tx: IdentityTransactionalPorts,
  organizationId: string,
  event: Pick<AuditEvent, 'target'>,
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
    case 'project':
      return hasProjectRepositories(tx)
        ? ((await tx.projects.findInOrganizations(event.target.id, [organizationId]))?.name ?? null)
        : null
    case 'scenario':
      return hasProjectRepositories(tx)
        ? ((await tx.scenarios.findInOrganizations(event.target.id, [organizationId]))?.name ??
            null)
        : null
    default:
      return null
  }
}

function hasProjectRepositories(tx: IdentityTransactionalPorts): tx is ProjectTransactionalPorts {
  return 'projects' in tx && 'scenarios' in tx
}
