import type { MeDto } from '@/application/platform/dtos/me'
import type { StoredUser } from '@/application/platform/ports/repositories'
import type { IdentityTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import { listOrganizationSummaries } from '../organizations/list-organization-summaries'

/** U2와 U3이 같은 계정 응답을 만들도록 구성원, 역할, 초대를 읽는다. */
export async function readMe(
  tx: IdentityTransactionalPorts,
  user: StoredUser,
  now: Date,
): Promise<MeDto> {
  const organizations = await listOrganizationSummaries(tx, user.id)
  const [roles, pending] = await Promise.all([
    tx.platformRoles.listByUser(user.id),
    user.email === null ? Promise.resolve([]) : tx.invitations.listPendingByEmail(user.email),
  ])
  return {
    provisioned: true,
    user: { id: user.id, email: user.email, displayName: user.displayName },
    organizations,
    platformRoles: roles.map((entry) => entry.role),
    pendingInvitationCount: pending.filter(
      (invitation) => invitation.expiresAt.getTime() > now.getTime(),
    ).length,
  }
}
