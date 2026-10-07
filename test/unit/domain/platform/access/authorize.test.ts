import { describe, expect, it } from 'vitest'
import { authorize, type Actor } from '@/domain/platform/access/authorize'
import type { Permission, PermissionScope } from '@/domain/platform/access/permissions'
import {
  ORGANIZATION_ROLES as DOMAIN_ORGANIZATION_ROLES,
  PLATFORM_ROLES as DOMAIN_PLATFORM_ROLES,
  type OrganizationRole,
  type PlatformRole,
} from '@/domain/platform/access/roles'

const ORGANIZATION_ROLES: readonly OrganizationRole[] = [
  'viewer',
  'editor',
  'budget_approver',
  'admin',
]
const PLATFORM_ROLES: readonly PlatformRole[] = ['price_publisher', 'platform_admin']
const PERMISSIONS: readonly Permission[] = [
  'project.read',
  'scenario.write',
  'budget.approve',
  'membership.manage',
  'catalog.edit',
  'catalog.publish',
  'contract.manage',
  'billing.read',
  'billing.manage',
  'enterprise.read',
  'enterprise.write',
  'decision.record',
  'resource.manage',
  'commercial_contract.read',
  'commercial_contract.manage',
  'portfolio.write',
  'portfolio.approve',
  'measurement.read',
  'measurement.manage',
  'value.read',
  'value.write',
  'value.review',
]
const ORG_EXPECTED: Readonly<Record<OrganizationRole, readonly Permission[]>> = {
  viewer: ['project.read', 'enterprise.read'],
  editor: [
    'project.read',
    'scenario.write',
    'enterprise.read',
    'enterprise.write',
    'portfolio.write',
    'decision.record',
    'value.write',
  ],
  budget_approver: [
    'project.read',
    'budget.approve',
    'billing.read',
    'enterprise.read',
    'commercial_contract.read',
    'measurement.read',
    'value.read',
    'value.write',
    'value.review',
    'portfolio.approve',
  ],
  admin: [
    'project.read',
    'scenario.write',
    'budget.approve',
    'membership.manage',
    'contract.manage',
    'billing.read',
    'billing.manage',
    'enterprise.read',
    'enterprise.write',
    'decision.record',
    'resource.manage',
    'commercial_contract.read',
    'commercial_contract.manage',
    'portfolio.write',
    'portfolio.approve',
    'measurement.read',
    'measurement.manage',
    'value.read',
    'value.write',
    'value.review',
  ],
}

function actorWith(role: OrganizationRole | PlatformRole): Actor {
  return {
    kind: 'user',
    userId: 'user-1',
    verifiedEmail: 'user@example.com',
    memberships: ORGANIZATION_ROLES.includes(role as OrganizationRole)
      ? [{ organizationId: 'org-1', roles: [role as OrganizationRole] }]
      : [],
    platformRoles: PLATFORM_ROLES.includes(role as PlatformRole) ? [role as PlatformRole] : [],
  }
}

const cases = [...ORGANIZATION_ROLES, ...PLATFORM_ROLES].flatMap((role) =>
  PERMISSIONS.flatMap((permission) =>
    (['organization', 'public'] as const).map((scopeKind) => {
      const allowed =
        scopeKind === 'organization'
          ? ORGANIZATION_ROLES.includes(role as OrganizationRole) &&
            ORG_EXPECTED[role as OrganizationRole]?.includes(permission)
          : role === 'price_publisher' &&
            (permission === 'catalog.edit' || permission === 'catalog.publish')
      const reason =
        scopeKind === 'organization' && PLATFORM_ROLES.includes(role as PlatformRole)
          ? 'not_member'
          : 'missing_permission'
      return [
        role,
        permission,
        scopeKind,
        allowed ? { allowed: true } : { allowed: false, reason },
      ] as const
    }),
  ),
)

describe('authorize', () => {
  it('역할 목록은 조직 역할 4개와 플랫폼 역할 2개다', () => {
    expect(DOMAIN_ORGANIZATION_ROLES).toEqual(ORGANIZATION_ROLES)
    expect(DOMAIN_PLATFORM_ROLES).toEqual(PLATFORM_ROLES)
  })

  it.each(cases)(
    '%s 역할의 %s 권한을 %s 범위에서 표와 같이 판단한다',
    (role, permission, scopeKind, expected) => {
      const scope: PermissionScope =
        scopeKind === 'organization'
          ? { kind: 'organization', organizationId: 'org-1' }
          : { kind: 'public' }

      expect(authorize(actorWith(role), permission, scope)).toEqual(expected)
    },
  )

  it('익명 행위자는 unauthenticated다', () => {
    expect(
      authorize({ kind: 'anonymous' }, 'project.read', {
        kind: 'organization',
        organizationId: 'org-1',
      }),
    ).toEqual({ allowed: false, reason: 'unauthenticated' })
  })

  it('다른 조직의 구성원 자격은 not_member다', () => {
    expect(
      authorize(actorWith('admin'), 'project.read', {
        kind: 'organization',
        organizationId: 'org-2',
      }),
    ).toEqual({ allowed: false, reason: 'not_member' })
  })

  it('제거된 구성원 자격은 행위자의 활성 자격에 포함되지 않아 권한을 주지 않는다', () => {
    const actor: Actor = {
      kind: 'user',
      userId: 'user-1',
      verifiedEmail: null,
      memberships: [],
      platformRoles: [],
    }

    expect(
      authorize(actor, 'membership.manage', { kind: 'organization', organizationId: 'org-1' }),
    ).toEqual({ allowed: false, reason: 'not_member' })
  })

  it('시스템 행위자는 사용자 권한을 받지 않는다', () => {
    expect(
      authorize({ kind: 'system', source: 'reference_seed' }, 'catalog.publish', {
        kind: 'public',
      }),
    ).toEqual({
      allowed: false,
      reason: 'unauthenticated',
    })
  })
})
