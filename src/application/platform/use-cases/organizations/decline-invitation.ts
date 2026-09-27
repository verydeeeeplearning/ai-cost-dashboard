import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { InvitationDto } from '@/application/platform/dtos/organizations'
import type { IdentityProvider } from '@/application/platform/ports/identity-provider'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { declineInvitation } from '@/domain/platform/organizations/invitation'
import { invitationView } from './invitation-view'
import { verifiedInvitationEmail } from './verified-invitation-email'
import { withIdentityTransaction } from './with-identity-transaction'

/** U20: 현재 확인된 이메일과 일치하는 대기 초대만 거절한다. */
export class DeclineInvitation {
  constructor(
    private readonly dependencies: {
      readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>
      readonly identityProvider: IdentityProvider
    },
  ) {}

  async execute(
    context: RequestContext,
    invitationId: string,
    clerkUserId: string,
    transaction?: IdentityTransactionalPorts | null,
  ): Promise<InvitationDto> {
    if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
    const email = await verifiedInvitationEmail(
      this.dependencies.identityProvider,
      this.dependencies.unitOfWork,
      context,
      clerkUserId,
      transaction,
    )
    const userId = context.actor.userId
    return withIdentityTransaction(this.dependencies.unitOfWork, transaction, async (tx) => {
      const account = await tx.users.findByClerkUserId(clerkUserId)
      if (account === null || account.deletedAt !== null || account.id !== userId) {
        throw new PlatformError('UNAUTHENTICATED')
      }
      const stored = await tx.invitations.findById(invitationId)
      if (stored === null) throw new PlatformError('NOT_FOUND')
      if (stored.status !== 'pending' || stored.email === null)
        throw new PlatformError('INVITATION_NOT_PENDING')
      declineInvitation({ ...stored, email: stored.email }, email)
      if (!(await tx.invitations.setStatus(invitationId, 'declined', userId, context.now))) {
        throw new PlatformError('INVITATION_NOT_PENDING')
      }
      await recordAuditEvent(
        context,
        {
          organizationId: stored.organizationId,
          action: 'invitation.declined',
          targetId: invitationId,
          details: {},
        },
        tx.audit,
      )
      return invitationView(tx, { ...stored, status: 'declined' }, context.now)
    })
  }
}
