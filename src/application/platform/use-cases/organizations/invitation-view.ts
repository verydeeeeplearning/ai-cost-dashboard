import type { InvitationDto } from '@/application/platform/dtos/organizations'
import { PlatformError } from '@/application/platform/platform-errors'
import type { StoredInvitation } from '@/application/platform/ports/repositories'
import type { IdentityTransactionalPorts } from '@/application/platform/ports/unit-of-work'

export async function invitationView(
  tx: IdentityTransactionalPorts,
  invitation: StoredInvitation,
  now: Date,
): Promise<InvitationDto> {
  const [organization, inviter] = await Promise.all([
    tx.organizations.findInOrganizations(invitation.organizationId, [invitation.organizationId]),
    tx.users.findById(invitation.invitedBy),
  ])
  if (organization === null || inviter === null) throw new PlatformError('INTEGRITY_VIOLATION')
  return {
    id: invitation.id,
    organization: { id: organization.id, name: organization.name },
    email: invitation.email,
    roles: invitation.roles,
    status:
      invitation.status === 'pending' && invitation.expiresAt <= now
        ? 'expired'
        : invitation.status,
    invitedBy: {
      id: inviter.id,
      displayName: inviter.displayName,
      isDeleted: inviter.deletedAt !== null,
    },
    createdAt: invitation.createdAt.toISOString(),
    expiresAt: invitation.expiresAt.toISOString(),
  }
}
