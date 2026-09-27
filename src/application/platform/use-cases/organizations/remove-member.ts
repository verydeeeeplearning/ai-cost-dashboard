import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { removeMembership } from '@/domain/platform/organizations/membership'
import { requireOrganization } from './require-organization'
import { withIdentityTransaction } from './with-identity-transaction'

/** U14: 본인 탈퇴와 관리자 제거에 마지막 관리자 규칙을 공통으로 적용한다. */
export class RemoveMember {
  constructor(private readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>) {}

  execute(
    context: RequestContext,
    organizationId: string,
    userId: string,
    transaction?: IdentityTransactionalPorts | null,
  ): Promise<{ readonly removed: true; readonly selfRemoval: boolean }> {
    return withIdentityTransaction(this.unitOfWork, transaction, async (tx) => {
      const selfRemoval = context.actor.kind === 'user' && context.actor.userId === userId
      await requireOrganization(
        tx,
        context,
        organizationId,
        selfRemoval ? 'membership.leave' : 'membership.remove',
        true,
      )
      const members = await tx.memberships.listByOrganization(organizationId)
      if (!members.some((member) => member.userId === userId && member.status === 'active'))
        throw new PlatformError('NOT_FOUND')
      removeMembership(members, userId)
      if (!(await tx.memberships.remove(organizationId, userId, context.now)))
        throw new PlatformError('NOT_FOUND')
      await recordAuditEvent(
        context,
        {
          organizationId,
          action: 'membership.removed',
          targetId: `${organizationId}:${userId}`,
          details: { userId, selfRemoval },
        },
        tx.audit,
      )
      return { removed: true, selfRemoval }
    })
  }
}
