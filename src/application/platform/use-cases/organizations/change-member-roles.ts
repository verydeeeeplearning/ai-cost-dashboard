import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { OrganizationRole } from '@/domain/platform/access/roles'
import { changeMembershipRoles } from '@/domain/platform/organizations/membership'
import type { MemberDto } from './list-members'
import { requireOrganization } from './require-organization'
import { withIdentityTransaction } from './with-identity-transaction'

/** U13: 조직 행 잠금 아래에서 마지막 관리자 규칙과 역할 정규화를 적용한다. */
export class ChangeMemberRoles {
  constructor(private readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>) {}

  execute(
    context: RequestContext,
    organizationId: string,
    userId: string,
    roles: readonly OrganizationRole[],
    transaction?: IdentityTransactionalPorts | null,
  ): Promise<MemberDto> {
    return withIdentityTransaction(this.unitOfWork, transaction, async (tx) => {
      await requireOrganization(tx, context, organizationId, 'membership.change_roles', true)
      const members = await tx.memberships.listByOrganization(organizationId)
      const before = members.find(
        (member) => member.userId === userId && member.status === 'active',
      )
      if (before === undefined) throw new PlatformError('NOT_FOUND')
      const changed = changeMembershipRoles(members, userId, roles)
      const after = changed.find((member) => member.userId === userId)
      if (after === undefined) throw new PlatformError('INTEGRITY_VIOLATION')
      if (!(await tx.memberships.updateRoles(organizationId, userId, after.roles)))
        throw new PlatformError('NOT_FOUND')
      await recordAuditEvent(
        context,
        {
          organizationId,
          action: 'membership.roles_changed',
          targetId: `${organizationId}:${userId}`,
          details: { userId, rolesBefore: before.roles, rolesAfter: after.roles, cause: 'admin' },
        },
        tx.audit,
      )
      const user = await tx.users.findById(userId)
      if (user === null) throw new PlatformError('INTEGRITY_VIOLATION')
      return {
        user: {
          id: user.id,
          displayName: user.displayName,
          email: user.email,
          isDeleted: user.deletedAt !== null,
        },
        roles: after.roles,
        joinedAt: after.joinedAt.toISOString(),
        isSelf: context.actor.kind === 'user' && context.actor.userId === userId,
      }
    })
  }
}
