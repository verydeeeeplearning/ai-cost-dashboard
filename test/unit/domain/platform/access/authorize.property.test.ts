import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { authorize, type Actor } from '@/domain/platform/access/authorize'
import type { OrganizationRole, PlatformRole } from '@/domain/platform/access/roles'

const organizationRoles: readonly OrganizationRole[] = [
  'viewer',
  'editor',
  'budget_approver',
  'admin',
]
const platformRoles: readonly PlatformRole[] = ['price_publisher', 'platform_admin']
const organizationPermissions = [
  'project.read',
  'scenario.write',
  'budget.approve',
  'membership.manage',
] as const

function user(
  memberships: Extract<Actor, { kind: 'user' }>['memberships'],
  roles: readonly PlatformRole[] = [],
): Actor {
  return {
    kind: 'user',
    userId: 'user-1',
    verifiedEmail: null,
    memberships,
    platformRoles: roles,
  }
}

describe('권한 판단의 속성', () => {
  it('조직 역할의 어떤 조합도 catalog.edit와 catalog.publish를 주지 않는다', () => {
    fc.assert(
      fc.property(fc.subarray([...organizationRoles]), (roles) => {
        const actor = user([{ organizationId: 'org-1', roles }])
        for (const permission of ['catalog.edit', 'catalog.publish'] as const) {
          expect(authorize(actor, permission, { kind: 'public' }).allowed).toBe(false)
        }
      }),
    )
  })

  it('플랫폼 역할의 어떤 조합도 조직 권한을 주지 않는다', () => {
    fc.assert(
      fc.property(fc.subarray([...platformRoles]), (roles) => {
        const actor = user([], roles)
        for (const permission of organizationPermissions) {
          expect(
            authorize(actor, permission, { kind: 'organization', organizationId: 'org-1' }),
          ).toEqual({ allowed: false, reason: 'not_member' })
        }
      }),
    )
  })

  it('권한 판단은 구성원 자격의 순서와 무관하다', () => {
    fc.assert(
      fc.property(
        fc.subarray([...organizationRoles]),
        fc.subarray([...organizationRoles]),
        (firstRoles, secondRoles) => {
          const memberships = [
            { organizationId: 'org-1', roles: firstRoles },
            { organizationId: 'org-2', roles: secondRoles },
          ]
          for (const permission of organizationPermissions) {
            const scope = { kind: 'organization' as const, organizationId: 'org-1' }
            expect(authorize(user(memberships), permission, scope)).toEqual(
              authorize(user([...memberships].reverse()), permission, scope),
            )
          }
        },
      ),
    )
  })
})
