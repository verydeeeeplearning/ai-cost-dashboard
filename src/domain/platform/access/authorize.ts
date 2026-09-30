import { ROLE_PERMISSIONS, type Permission, type PermissionScope } from './permissions'
import type { OrganizationRole, PlatformRole } from './roles'

export interface ActiveMembership {
  readonly organizationId: string
  readonly roles: readonly OrganizationRole[]
}

export type Actor =
  | { readonly kind: 'anonymous' }
  | { readonly kind: 'registration_required'; readonly clerkUserId: string }
  | {
      readonly kind: 'user'
      readonly userId: string
      readonly verifiedEmail: string | null
      /** 제거된 자격은 포함하지 않는다. */
      readonly memberships: readonly ActiveMembership[]
      readonly platformRoles: readonly PlatformRole[]
    }
  | {
      readonly kind: 'system'
      /**
       * auto_publish_policy는 등급 A 변경을 자동 발행하는 시스템 정책이고(2D 단계 5), catalog_cron은 인증한 일일
       * 가격 수집이다(2C 단계 4).
       */
      readonly source: 'clerk_webhook' | 'reference_seed' | 'auto_publish_policy' | 'catalog_cron'
    }

export type AuthorizationResult =
  | { readonly allowed: true }
  | {
      readonly allowed: false
      readonly reason: 'unauthenticated' | 'not_member' | 'missing_permission'
    }

/** 조직 권한은 대상 조직의 활성 자격에서, 공개 기준정보 권한은 플랫폼 역할에서만 확인한다. */
export function authorize(
  actor: Actor,
  permission: Permission,
  scope: PermissionScope,
): AuthorizationResult {
  if (actor.kind !== 'user') {
    return { allowed: false, reason: 'unauthenticated' }
  }
  if (scope.kind === 'organization') {
    const membership = actor.memberships.find(
      ({ organizationId }) => organizationId === scope.organizationId,
    )
    if (membership === undefined) {
      return { allowed: false, reason: 'not_member' }
    }
    return membership.roles.some((role) => ROLE_PERMISSIONS[role].includes(permission))
      ? { allowed: true }
      : { allowed: false, reason: 'missing_permission' }
  }
  return actor.platformRoles.some((role) => ROLE_PERMISSIONS[role].includes(permission))
    ? { allowed: true }
    : { allowed: false, reason: 'missing_permission' }
}
