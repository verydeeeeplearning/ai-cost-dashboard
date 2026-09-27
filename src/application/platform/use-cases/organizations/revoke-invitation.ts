import type { InvitationDto } from '@/application/platform/dtos/organizations'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { invitationView } from './invitation-view'
import { requireOrganization } from './require-organization'
import { withIdentityTransaction } from './with-identity-transaction'

/** U17: 대기 중인 초대만 취소하고, 상태 변경과 감사 기록을 함께 저장한다. */
export class RevokeInvitation {
  constructor(private readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>) {}

  execute(
    context: RequestContext,
    organizationId: string,
    invitationId: string,
    transaction?: IdentityTransactionalPorts | null,
  ): Promise<InvitationDto> {
    return withIdentityTransaction(this.unitOfWork, transaction, async (tx) => {
      await requireOrganization(tx, context, organizationId, 'invitation.revoke')
      const invitation = await tx.invitations.findInOrganizations(invitationId, [organizationId])
      if (invitation === null) throw new PlatformError('NOT_FOUND')
      if (invitation.status !== 'pending') throw new PlatformError('INVITATION_NOT_PENDING')
      if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
      if (
        !(await tx.invitations.setStatus(
          invitationId,
          'revoked',
          context.actor.userId,
          context.now,
        ))
      ) {
        throw new PlatformError('INVITATION_NOT_PENDING')
      }
      await recordAuditEvent(
        context,
        { organizationId, action: 'invitation.revoked', targetId: invitationId, details: {} },
        tx.audit,
      )
      return invitationView(tx, { ...invitation, status: 'revoked' }, context.now)
    })
  }
}
