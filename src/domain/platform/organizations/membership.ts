import { ORGANIZATION_ROLES, type OrganizationRole } from '@/domain/platform/access/roles'
import { PlatformDomainError } from '@/domain/platform/platform-error'

export interface Membership {
  readonly organizationId: string
  readonly userId: string
  readonly roles: readonly OrganizationRole[]
  readonly status: 'active' | 'removed'
  readonly joinedAt: Date
}

/** 중복을 제거하고, 포함 관계에 따라 역할을 정리한 뒤 표의 순서로 정렬한다. */
export function normalizeMembershipRoles(
  roles: readonly OrganizationRole[],
): readonly OrganizationRole[] {
  if (roles.length === 0 || roles.some((role) => !ORGANIZATION_ROLES.includes(role))) {
    throw new PlatformDomainError('VALIDATION_FAILED', '조직 역할을 1개 이상 지정해야 한다.')
  }
  const unique = new Set(roles)
  if (unique.has('admin')) return ['admin']
  if (unique.size > 1) unique.delete('viewer')
  return ORGANIZATION_ROLES.filter((role) => unique.has(role))
}

function activeTarget(memberships: readonly Membership[], userId: string): Membership {
  const target = memberships.find(
    (member) => member.userId === userId && member.status === 'active',
  )
  if (target === undefined) {
    throw new PlatformDomainError('NOT_FOUND', '활성 구성원을 찾을 수 없다.')
  }
  return target
}

function requireActiveAdmin(memberships: readonly Membership[], organizationId: string): void {
  if (
    !memberships.some(
      (member) =>
        member.organizationId === organizationId &&
        member.status === 'active' &&
        member.roles.includes('admin'),
    )
  ) {
    throw new PlatformDomainError(
      'LAST_ADMIN_REQUIRED',
      '조직에 활성 관리자가 1명 이상 있어야 한다.',
    )
  }
}

/** 같은 조직의 구성원 변경 뒤에 남는 활성 관리자가 있는지 확인한다. */
export function changeMembershipRoles(
  memberships: readonly Membership[],
  userId: string,
  roles: readonly OrganizationRole[],
): readonly Membership[] {
  const target = activeTarget(memberships, userId)
  const normalized = normalizeMembershipRoles(roles)
  const changed = memberships.map((member) =>
    member.organizationId === target.organizationId && member.userId === userId
      ? { ...member, roles: normalized }
      : member,
  )
  requireActiveAdmin(changed, target.organizationId)
  return changed
}

export function removeMembership(
  memberships: readonly Membership[],
  userId: string,
): readonly Membership[] {
  const target = activeTarget(memberships, userId)
  const changed = memberships.map((member) =>
    member.organizationId === target.organizationId && member.userId === userId
      ? { ...member, status: 'removed' as const }
      : member,
  )
  requireActiveAdmin(changed, target.organizationId)
  return changed
}

/** 본인 탈퇴에도 구성원 제거와 같은 마지막 관리자 규칙을 적용한다. */
export function leaveOrganization(
  memberships: readonly Membership[],
  userId: string,
): readonly Membership[] {
  return removeMembership(memberships, userId)
}

/** 계정 삭제를 반영한 뒤, 관리자가 없다면 가장 먼저 가입한 활성 구성원을 승격한다. */
export function promoteEarliestActiveMember(
  memberships: readonly Membership[],
): readonly Membership[] {
  const active = memberships.filter((member) => member.status === 'active')
  if (active.some((member) => member.roles.includes('admin'))) return memberships
  const earliest = [...active].sort(
    (left, right) =>
      left.joinedAt.getTime() - right.joinedAt.getTime() || left.userId.localeCompare(right.userId),
  )[0]
  if (earliest === undefined) return memberships
  return memberships.map((member) =>
    member === earliest ? { ...member, roles: ['admin'] as const } : member,
  )
}
