import 'server-only'
import { auth } from '@clerk/nextjs/server'
import type { CurrentActorPort } from '@/application/platform/ports/current-actor'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import type { Actor } from '@/domain/platform/access/authorize'

/** Clerk 세션 ID로 저장된 사용자와 활성 역할을 조회한다. */
export class ClerkCurrentActor implements CurrentActorPort {
  constructor(private readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>) {}

  async current(): Promise<Actor> {
    let clerkUserId: string | null
    try {
      clerkUserId = (await auth()).userId
    } catch {
      throw new PlatformError('IDENTITY_PROVIDER_UNAVAILABLE')
    }
    if (clerkUserId === null) return { kind: 'anonymous' }

    return this.unitOfWork.run(async (tx) => {
      const user = await tx.users.findByClerkUserId(clerkUserId)
      if (user === null) return { kind: 'registration_required', clerkUserId }
      if (user.deletedAt !== null) return { kind: 'anonymous' }
      const [memberships, platformRoles] = await Promise.all([
        tx.memberships.listByUser(user.id),
        tx.platformRoles.listByUser(user.id),
      ])
      return {
        kind: 'user',
        userId: user.id,
        verifiedEmail: user.email,
        memberships: memberships
          .filter((membership) => membership.status === 'active')
          .map(({ organizationId, roles }) => ({ organizationId, roles })),
        platformRoles: platformRoles.map(({ role }) => role),
      }
    })
  }
}
