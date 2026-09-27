import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'

export interface ClerkUserUpdatedInput {
  readonly svixId: string
  readonly clerkUserId: string
  readonly email: string | null
  readonly displayName: string | null
  readonly requestId: string
  readonly now: Date
}

/** U5: Clerk의 확인된 프로필을 동기화하고, 같은 메시지 ID의 재전송은 건너뛴다. */
export class HandleClerkUserUpdated {
  constructor(private readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>) {}

  execute(input: ClerkUserUpdatedInput): Promise<{ readonly processed: boolean }> {
    return this.unitOfWork.run(async (tx) => {
      if (!(await tx.webhookEvents.claim(input.svixId, 'user.updated', input.now))) {
        return { processed: false }
      }
      const user = await tx.users.findByClerkUserId(input.clerkUserId)
      if (user === null || user.deletedAt !== null) return { processed: false }
      await tx.users.updateProfile(
        user.id,
        input.email?.trim().toLowerCase() ?? null,
        input.displayName?.trim() || null,
        input.now,
      )
      return { processed: true }
    })
  }
}
