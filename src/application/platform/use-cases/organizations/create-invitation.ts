import type { IdGenerator } from '@/application/ports/id-generator'
import type { InvitationDto } from '@/application/platform/dtos/organizations'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { OrganizationRole } from '@/domain/platform/access/roles'
import {
  createOrganizationInvitation,
  normalizeInvitationEmail,
} from '@/domain/platform/organizations/invitation'
import { invitationView } from './invitation-view'
import { requireOrganization } from './require-organization'
import { withIdentityTransaction } from './with-identity-transaction'

/** U16: 중복과 한도를 확인한 뒤, 필요하면 개인 조직을 팀으로 바꾸고 초대를 추가한다. */
export class CreateInvitation {
  constructor(
    private readonly dependencies: {
      readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>
      readonly ids: IdGenerator
    },
  ) {}

  async execute(
    context: RequestContext,
    organizationId: string,
    email: string,
    roles: readonly OrganizationRole[],
    transaction?: IdentityTransactionalPorts | null,
  ): Promise<InvitationDto> {
    if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
    const actorUserId = context.actor.userId
    return withIdentityTransaction(this.dependencies.unitOfWork, transaction, async (tx) => {
      const organization = await requireOrganization(
        tx,
        context,
        organizationId,
        'invitation.create',
        true,
      )
      const normalizedEmail = normalizeInvitationEmail(email)
      const usersWithEmail = await tx.users.listByEmail(normalizedEmail)
      if (
        (
          await Promise.all(
            usersWithEmail.map((user) => tx.memberships.findActive(organizationId, user.id)),
          )
        ).some((membership) => membership !== null)
      ) {
        throw new PlatformError('ALREADY_MEMBER')
      }
      const existing = await tx.invitations.findPending(organizationId, normalizedEmail)
      if (existing !== null) {
        if (existing.expiresAt > context.now) throw new PlatformError('INVITATION_EXISTS')
        if (!(await tx.invitations.setStatus(existing.id, 'revoked', actorUserId, context.now))) {
          throw new PlatformError('INVITATION_EXISTS')
        }
        await recordAuditEvent(
          context,
          {
            organizationId,
            action: 'invitation.revoked',
            targetId: existing.id,
            reason: 'expired_replaced',
            details: {},
          },
          tx.audit,
        )
      }
      const pending = (await tx.invitations.listByOrganization(organizationId)).filter(
        (invitation) => invitation.status === 'pending' && invitation.expiresAt > context.now,
      )
      if (pending.length >= 50)
        throw new PlatformError('QUOTA_EXCEEDED', undefined, {
          details: { quota: 'organization_pending_invitations', limit: 50 },
        })
      const created = createOrganizationInvitation(organization, {
        id: this.dependencies.ids.next(),
        email,
        roles,
        createdAt: context.now,
      })
      await tx.invitations.insert({
        ...created.invitation,
        email: created.invitation.email,
        invitedBy: actorUserId,
        createdAt: context.now,
      })
      if (created.organization.kind !== organization.kind)
        await tx.organizations.setKind(organizationId, 'team')
      await recordAuditEvent(
        context,
        {
          organizationId,
          action: 'invitation.created',
          targetId: created.invitation.id,
          details: { roles: created.invitation.roles },
        },
        tx.audit,
      )
      return invitationView(
        tx,
        {
          ...created.invitation,
          invitedBy: actorUserId,
          createdAt: context.now,
        },
        context.now,
      )
    })
  }
}
