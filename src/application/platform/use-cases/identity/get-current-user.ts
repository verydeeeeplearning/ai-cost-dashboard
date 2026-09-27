import type { MeDto } from '@/application/platform/dtos/me'
import { UNPROVISIONED_ME } from '@/application/platform/dtos/me'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  UnitOfWork,
  IdentityTransactionalPorts,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { readMe } from './read-me'

/** U3: 로그인한 Clerk ID에 연결된 사용자와 조직 요약을 반환한다. */
export class GetCurrentUser {
  constructor(private readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>) {}

  async execute(context: RequestContext, clerkUserId: string): Promise<MeDto> {
    if (
      context.actor.kind === 'anonymous' ||
      context.actor.kind === 'system' ||
      (context.actor.kind === 'registration_required' && context.actor.clerkUserId !== clerkUserId)
    ) {
      throw new PlatformError('UNAUTHENTICATED')
    }
    return this.unitOfWork.run(async (tx) => {
      const user = await tx.users.findByClerkUserId(clerkUserId)
      if (context.actor.kind === 'user' && user !== null && context.actor.userId !== user.id) {
        throw new PlatformError('UNAUTHENTICATED')
      }
      return user === null || user.deletedAt !== null
        ? UNPROVISIONED_ME
        : readMe(tx, user, context.now)
    })
  }
}
