import { PlatformError } from '@/application/platform/platform-errors'
import type { IdentityProvider } from '@/application/platform/ports/identity-provider'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'

/** 수락·거절 시점에 신원 공급자의 확인된 이메일을 다시 조회한다. */
export async function verifiedInvitationEmail(
  identityProvider: IdentityProvider,
  unitOfWork: UnitOfWork<IdentityTransactionalPorts>,
  context: RequestContext,
  clerkUserId: string,
  transaction?: IdentityTransactionalPorts | null,
): Promise<string> {
  if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
  const user =
    transaction === null || transaction === undefined
      ? await unitOfWork.run((tx) => tx.users.findByClerkUserId(clerkUserId))
      : await transaction.users.findByClerkUserId(clerkUserId)
  if (user === null || user.deletedAt !== null || user.id !== context.actor.userId) {
    throw new PlatformError('UNAUTHENTICATED')
  }
  try {
    const profile = await identityProvider.verifiedProfile(clerkUserId)
    return profile.verifiedEmail ?? ''
  } catch {
    throw new PlatformError('IDENTITY_PROVIDER_UNAVAILABLE')
  }
}
