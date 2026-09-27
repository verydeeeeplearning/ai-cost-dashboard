import 'server-only'
import { clerkClient } from '@clerk/nextjs/server'
import type {
  IdentityProvider,
  VerifiedProfile,
} from '@/application/platform/ports/identity-provider'
import { PlatformError } from '@/application/platform/platform-errors'

/** Clerk Backend API에서 기본 이메일의 확인 상태와 표시 이름을 다시 조회한다. */
export class ClerkIdentityProvider implements IdentityProvider {
  async verifiedProfile(clerkUserId: string): Promise<VerifiedProfile> {
    try {
      const user = await (await clerkClient()).users.getUser(clerkUserId)
      const email = user.primaryEmailAddress
      return {
        verifiedEmail:
          email?.verification?.status === 'verified'
            ? email.emailAddress.trim().toLowerCase()
            : null,
        displayName: user.fullName?.trim() || null,
      }
    } catch {
      throw new PlatformError('IDENTITY_PROVIDER_UNAVAILABLE')
    }
  }
}
