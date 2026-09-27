import type { InvitationDto } from '@/application/platform/dtos/organizations'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { invitationView } from './invitation-view'
import { requireOrganization } from './require-organization'

export type InvitationListStatus = 'pending' | 'expired' | 'all'

/** U15: 초대의 만료 표시는 응답에서만 계산하고, 저장 상태는 변경하지 않는다. */
export class ListOrganizationInvitations {
  constructor(private readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>) {}

  execute(
    context: RequestContext,
    organizationId: string,
    status: InvitationListStatus = 'pending',
  ): Promise<readonly InvitationDto[]> {
    return this.unitOfWork.run(async (tx) => {
      await requireOrganization(tx, context, organizationId, 'membership.list')
      const stored = await tx.invitations.listByOrganization(organizationId)
      const views = await Promise.all(
        stored.map((invitation) => invitationView(tx, invitation, context.now)),
      )
      return status === 'all' ? views : views.filter((invitation) => invitation.status === status)
    })
  }
}
