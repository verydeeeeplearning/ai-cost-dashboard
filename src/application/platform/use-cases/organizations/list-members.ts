import { PlatformError } from '@/application/platform/platform-errors'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { OrganizationRole } from '@/domain/platform/access/roles'
import { requireOrganization } from './require-organization'

export interface MemberDto {
  readonly user: {
    readonly id: string
    readonly displayName: string | null
    readonly email: string | null
    readonly isDeleted?: boolean
  }
  readonly roles: readonly OrganizationRole[]
  readonly joinedAt: string
  readonly isSelf: boolean
}

/** U12: 조직 관리 권한이 있는 행위자에게 활성 구성원만 반환한다. */
export class ListMembers {
  constructor(private readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>) {}

  execute(context: RequestContext, organizationId: string): Promise<readonly MemberDto[]> {
    return this.unitOfWork.run(async (tx) => {
      await requireOrganization(tx, context, organizationId, 'membership.list')
      const members = (await tx.memberships.listByOrganization(organizationId))
        .filter((member) => member.status === 'active')
        .sort(
          (left, right) =>
            left.joinedAt.getTime() - right.joinedAt.getTime() ||
            left.userId.localeCompare(right.userId),
        )
      return Promise.all(
        members.map(async (member) => {
          const user = await tx.users.findById(member.userId)
          if (user === null) throw new PlatformError('INTEGRITY_VIOLATION')
          return {
            user: {
              id: user.id,
              displayName: user.displayName,
              email: user.email,
              isDeleted: user.deletedAt !== null,
            },
            roles: member.roles,
            joinedAt: member.joinedAt.toISOString(),
            isSelf: context.actor.kind === 'user' && context.actor.userId === member.userId,
          }
        }),
      )
    })
  }
}
