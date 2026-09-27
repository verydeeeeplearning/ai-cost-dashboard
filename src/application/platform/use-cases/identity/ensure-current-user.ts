import type { IdGenerator } from '@/application/ports/id-generator'
import type { MeDto } from '@/application/platform/dtos/me'
import type {
  IdentityProvider,
  VerifiedProfile,
} from '@/application/platform/ports/identity-provider'
import type { StoredUser } from '@/application/platform/ports/repositories'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import { createPersonalOrganization } from '@/domain/platform/organizations/organization'
import { readMe } from './read-me'

const PROFILE_REFRESH_MS = 24 * 60 * 60 * 1000

export interface EnsureCurrentUserDependencies {
  readonly unitOfWork: UnitOfWork<IdentityTransactionalPorts>
  readonly identityProvider: IdentityProvider
  readonly ids: IdGenerator
  readonly platformAdminEmails: readonly string[]
}

function needsProfileRefresh(user: StoredUser | null, now: Date): boolean {
  return (
    user === null ||
    user.profileSyncedAt === null ||
    now.getTime() - user.profileSyncedAt.getTime() >= PROFILE_REFRESH_MS
  )
}

/** U2: 첫 로그인의 저장 행을 만들고, 24시간 주기로 확인된 프로필과 플랫폼 역할을 동기화한다. */
export class EnsureCurrentUser {
  constructor(private readonly dependencies: EnsureCurrentUserDependencies) {}

  async execute(
    context: RequestContext,
    clerkUserId: string,
  ): Promise<{ readonly created: boolean; readonly me: MeDto }> {
    if (
      context.actor.kind === 'anonymous' ||
      context.actor.kind === 'system' ||
      (context.actor.kind === 'registration_required' && context.actor.clerkUserId !== clerkUserId)
    ) {
      throw new PlatformError('UNAUTHENTICATED')
    }
    const before = await this.dependencies.unitOfWork.run((tx) =>
      tx.users.findByClerkUserId(clerkUserId),
    )
    if (before?.deletedAt !== null && before?.deletedAt !== undefined) {
      throw new PlatformError('UNAUTHENTICATED')
    }
    if (context.actor.kind === 'user' && before === null) throw new PlatformError('UNAUTHENTICATED')
    if (context.actor.kind === 'user' && before !== null && context.actor.userId !== before.id) {
      throw new PlatformError('UNAUTHENTICATED')
    }
    const profile = needsProfileRefresh(before, context.now)
      ? await this.verifiedProfile(clerkUserId)
      : null
    return this.dependencies.unitOfWork.run(async (tx) => {
      let user = await tx.users.findByClerkUserId(clerkUserId)
      if (user?.deletedAt !== null && user?.deletedAt !== undefined) {
        throw new PlatformError('UNAUTHENTICATED')
      }
      if (context.actor.kind === 'user' && user !== null && context.actor.userId !== user.id) {
        throw new PlatformError('UNAUTHENTICATED')
      }
      let created = false
      if (user === null) {
        const id = this.dependencies.ids.next()
        const inserted = await tx.users.insertIfAbsent({
          id,
          clerkUserId,
          email: profile?.verifiedEmail ?? null,
          displayName: profile?.displayName ?? null,
          profileSyncedAt: context.now,
        })
        if (inserted) {
          const personal = createPersonalOrganization(this.dependencies.ids.next(), id, context.now)
          await tx.organizations.insert(personal.organization)
          await tx.memberships.insert(personal.membership)
          await tx.usage.insert(personal.organization.id, context.now)
          await recordAuditEvent(
            this.auditContext(context, id),
            {
              organizationId: personal.organization.id,
              action: 'organization.created',
              targetId: personal.organization.id,
              details: { kind: 'personal' },
            },
            tx.audit,
          )
          created = true
        }
        user = await tx.users.findByClerkUserId(clerkUserId)
        if (user === null) throw new Error('추가한 사용자 행을 찾을 수 없다.')
      } else if (profile !== null && needsProfileRefresh(user, context.now)) {
        await tx.users.updateProfile(
          user.id,
          profile.verifiedEmail,
          profile.displayName,
          context.now,
        )
        user = {
          ...user,
          email: profile.verifiedEmail,
          displayName: profile.displayName,
          profileSyncedAt: context.now,
        }
      }
      await this.syncPlatformAdmin(tx, context, user)
      return { created, me: await readMe(tx, user, context.now) }
    })
  }

  private async verifiedProfile(clerkUserId: string): Promise<VerifiedProfile> {
    try {
      const profile = await this.dependencies.identityProvider.verifiedProfile(clerkUserId)
      return { ...profile, verifiedEmail: profile.verifiedEmail?.trim().toLowerCase() ?? null }
    } catch {
      throw new PlatformError('IDENTITY_PROVIDER_UNAVAILABLE')
    }
  }

  private auditContext(context: RequestContext, userId: string): RequestContext {
    return {
      ...context,
      actor: { kind: 'user', userId, verifiedEmail: null, memberships: [], platformRoles: [] },
    }
  }

  private async syncPlatformAdmin(
    tx: IdentityTransactionalPorts,
    context: RequestContext,
    user: StoredUser,
  ): Promise<void> {
    const current = await tx.platformRoles.listByUser(user.id)
    const listed =
      user.email !== null &&
      this.dependencies.platformAdminEmails.some(
        (email) => email.trim().toLowerCase() === user.email,
      )
    const environmentRole = current.find(
      (entry) => entry.role === 'platform_admin' && entry.source === 'environment',
    )
    if (listed && !current.some((entry) => entry.role === 'platform_admin')) {
      await tx.platformRoles.grant(user.id, 'platform_admin', 'environment', null, context.now)
      await recordAuditEvent(
        this.auditContext(context, user.id),
        {
          organizationId: null,
          action: 'platform_role.granted',
          targetId: user.id,
          details: { role: 'platform_admin', source: 'environment' },
        },
        tx.audit,
      )
    } else if (!listed && environmentRole !== undefined) {
      await tx.platformRoles.revoke(user.id, 'platform_admin', 'environment')
      await recordAuditEvent(
        this.auditContext(context, user.id),
        {
          organizationId: null,
          action: 'platform_role.revoked',
          targetId: user.id,
          details: { role: 'platform_admin', source: 'environment' },
        },
        tx.audit,
      )
    }
  }
}
