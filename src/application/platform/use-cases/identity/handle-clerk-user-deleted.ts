import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { promoteEarliestActiveMember } from '@/domain/platform/organizations/membership'

export interface ClerkUserDeletedInput {
  readonly svixId: string
  readonly clerkUserId: string
  readonly requestId: string
  readonly now: Date
}

/** U4: 계정 삭제와 자격 제거, 관리자 승계, 초대 취소를 한 트랜잭션에 기록한다. */
export class HandleClerkUserDeleted {
  constructor(private readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>) {}

  execute(input: ClerkUserDeletedInput): Promise<{ readonly processed: boolean }> {
    return this.unitOfWork.run(async (tx) => {
      const existing = await tx.users.findByClerkUserId(input.clerkUserId)
      if (existing === null) return { processed: false }
      if (!(await tx.webhookEvents.claim(input.svixId, 'user.deleted', input.now))) {
        return { processed: false }
      }
      const user = await tx.users.findById(existing.id, true)
      if (user === null || user.deletedAt !== null) return { processed: false }

      const memberships = await tx.memberships.listByUser(user.id)
      const invitations =
        user.email === null ? [] : await tx.invitations.listPendingByEmail(user.email)
      const organizationIds = [
        ...new Set([
          ...memberships.map((member) => member.organizationId),
          ...invitations.map((invitation) => invitation.organizationId),
        ]),
      ].sort()
      for (const organizationId of organizationIds) {
        await tx.organizations.lockForUpdate(organizationId)
      }
      if (!(await tx.users.deleteProfile(user.id, input.now))) return { processed: false }

      const context: RequestContext = {
        actor: { kind: 'system', source: 'clerk_webhook' },
        requestId: input.requestId,
        now: input.now,
      }
      await recordAuditEvent(
        context,
        {
          organizationId: null,
          action: 'user.deleted',
          targetId: user.id,
          details: { source: 'clerk_webhook' },
        },
        tx.audit,
      )
      for (const member of memberships) {
        if (!(await tx.memberships.remove(member.organizationId, user.id, input.now))) continue
        await recordAuditEvent(
          context,
          {
            organizationId: member.organizationId,
            action: 'membership.removed',
            targetId: `${member.organizationId}:${user.id}`,
            details: { userId: user.id, selfRemoval: false },
          },
          tx.audit,
        )
      }
      for (const invitation of invitations) {
        if (!(await tx.invitations.revokeForDeletedAccount(invitation.id))) continue
        await recordAuditEvent(
          context,
          {
            organizationId: invitation.organizationId,
            action: 'invitation.revoked',
            targetId: invitation.id,
            reason: 'account_deleted',
            details: {},
          },
          tx.audit,
        )
      }
      for (const organizationId of new Set(memberships.map((member) => member.organizationId))) {
        await promoteAdmin(tx, context, organizationId)
      }
      return { processed: true }
    })
  }
}

async function promoteAdmin(
  tx: IdentityTransactionalPorts,
  context: RequestContext,
  organizationId: string,
): Promise<void> {
  const before = await tx.memberships.listByOrganization(organizationId)
  const after = promoteEarliestActiveMember(before)
  const promoted = after.find((member) => {
    const previous = before.find((item) => item.userId === member.userId)
    return (
      previous !== undefined &&
      previous.status === 'active' &&
      !previous.roles.includes('admin') &&
      member.roles.includes('admin')
    )
  })
  if (promoted === undefined) return
  const previous = before.find((member) => member.userId === promoted.userId)!
  await tx.memberships.updateRoles(organizationId, promoted.userId, promoted.roles)
  await recordAuditEvent(
    context,
    {
      organizationId,
      action: 'membership.roles_changed',
      targetId: `${organizationId}:${promoted.userId}`,
      details: {
        userId: promoted.userId,
        rolesBefore: previous.roles,
        rolesAfter: promoted.roles,
        cause: 'last_admin_deleted',
      },
    },
    tx.audit,
  )
}
