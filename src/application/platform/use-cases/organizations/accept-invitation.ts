import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { OrganizationSummary } from '@/application/platform/dtos/me'
import type { IdentityProvider } from '@/application/platform/ports/identity-provider'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { acceptInvitation } from '@/domain/platform/organizations/invitation'
import { listOrganizationSummaries } from './list-organization-summaries'
import { verifiedInvitationEmail } from './verified-invitation-email'
import { withIdentityTransaction } from './with-identity-transaction'

/** U19: 현재 확인된 이메일을 비교하고, 제거된 자격은 초대 역할로 다시 활성화한다. */
export class AcceptInvitation {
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
  ): Promise<{ readonly organization: OrganizationSummary }> {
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
      acceptInvitation({ ...stored, email: stored.email }, email, context.now)
      const organization = await tx.organizations.lockForUpdate(stored.organizationId)
      if (organization === null) throw new PlatformError('NOT_FOUND')
      const current = await tx.memberships.findAny(stored.organizationId, userId)
      if (current?.status === 'active') throw new PlatformError('ALREADY_MEMBER')
      if (current === null) {
        await tx.memberships.insert({
          organizationId: stored.organizationId,
          userId,
          roles: stored.roles,
          status: 'active',
          joinedAt: context.now,
        })
      } else if (
        !(await tx.memberships.reactivate(stored.organizationId, userId, stored.roles, context.now))
      ) {
        throw new PlatformError('ALREADY_MEMBER')
      }
      if (!(await tx.invitations.setStatus(invitationId, 'accepted', userId, context.now))) {
        throw new PlatformError('INVITATION_NOT_PENDING')
      }
      await recordAuditEvent(
        context,
        {
          organizationId: stored.organizationId,
          action: 'invitation.accepted',
          targetId: invitationId,
          details: { userId, roles: stored.roles },
        },
        tx.audit,
      )
      const summaries = await listOrganizationSummaries(tx, userId)
      const summary = summaries.find((item) => item.id === stored.organizationId)
      if (summary === undefined) throw new PlatformError('INTEGRITY_VIOLATION')
      return { organization: summary }
    })
  }
}
