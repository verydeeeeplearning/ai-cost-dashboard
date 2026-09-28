import { describe, expect, it } from 'vitest'
import { authorize, type Actor } from '@/domain/platform/access/authorize'
import { requiredPermission } from '@/domain/platform/access/required-permission'
import type { Permission } from '@/domain/platform/access/permissions'
import type { OrganizationRole, PlatformRole } from '@/domain/platform/access/roles'

const actor = (
  roles: readonly OrganizationRole[] = [],
  platformRoles: readonly PlatformRole[] = [],
): Actor => ({
  kind: 'user',
  userId: 'user',
  verifiedEmail: null,
  memberships: roles.length === 0 ? [] : [{ organizationId: 'org', roles }],
  platformRoles,
})
describe('2C 조직 계약·실적과 플랫폼 권한', () => {
  it.each([
    ['admin', 'contract.manage', true],
    ['admin', 'billing.read', true],
    ['admin', 'billing.manage', true],
    ['budget_approver', 'billing.read', true],
    ['budget_approver', 'billing.manage', false],
    ['editor', 'billing.read', false],
    ['viewer', 'contract.manage', false],
  ] as const)('%s의 %s 권한은 %s다', (role, permission, allowed) => {
    expect(
      authorize(actor([role]), permission as Permission, {
        kind: 'organization',
        organizationId: 'org',
      }).allowed,
    ).toBe(allowed)
  })
  it('조직 관리자는 공개 가격을 발행할 수 없고 플랫폼 역할은 고객 자료 권한을 얻지 않는다', () => {
    expect(authorize(actor(['admin']), 'catalog.publish', { kind: 'public' }).allowed).toBe(false)
    for (const role of ['platform_admin', 'price_publisher'] as const) {
      expect(
        authorize(actor([], [role]), 'billing.read' as Permission, {
          kind: 'organization',
          organizationId: 'org',
        }).allowed,
      ).toBe(false)
      expect(
        authorize(actor([], [role]), 'project.read', {
          kind: 'organization',
          organizationId: 'org',
        }).allowed,
      ).toBe(false)
    }
    expect(
      authorize(actor([], ['platform_admin']), 'catalog.publish', { kind: 'public' }).allowed,
    ).toBe(false)
    expect(
      authorize(actor([], ['price_publisher']), 'catalog.publish', { kind: 'public' }).allowed,
    ).toBe(true)
  })
  it('플랫폼 역할 관리는 조직 권한과 별도의 platform_admin 동작이다', () => {
    for (const action of [
      'platform_role.list',
      'platform_role.grant',
      'platform_role.revoke',
    ] as const)
      expect(requiredPermission(action)).toEqual({ kind: 'platform_role', role: 'platform_admin' })
  })
})
