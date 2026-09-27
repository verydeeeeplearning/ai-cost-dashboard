import type { InvitationDto } from '@/application/platform/dtos/organizations'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { normalizeInvitationEmail } from '@/domain/platform/organizations/invitation'
import { invitationView } from './invitation-view'

/** U18: 행위자의 확인된 이메일에 보낸 만료 전 초대만 반환한다. */
export class ListMyInvitations {
  constructor(private readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>) {}

  async execute(context: RequestContext): Promise<readonly InvitationDto[]> {
    if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
    const email = context.actor.verifiedEmail
    if (email === null) return Promise.resolve([])
    return this.unitOfWork.run(async (tx) => {
      const invitations = await tx.invitations.listPendingByEmail(normalizeInvitationEmail(email))
      return Promise.all(
        invitations
          .filter((invitation) => invitation.expiresAt > context.now)
          .map((invitation) => invitationView(tx, invitation, context.now)),
      )
    })
  }
}
