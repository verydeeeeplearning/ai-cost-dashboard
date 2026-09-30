import { describe, expect, it } from 'vitest'
import {
  PLATFORM_ACTIONS,
  requiredPermission,
  type PlatformAction,
} from '@/domain/platform/access/required-permission'
import type { Permission } from '@/domain/platform/access/permissions'

const permission = (value: Permission) => ({ kind: 'permission', permission: value }) as const

/** 계획의 '동작별 필요 권한' 표를 구현 상수와 독립적으로 기록한 기대값이다. */
const EXPECTED = {
  'project.read': permission('project.read'),
  'scenario.read': permission('project.read'),
  'revision.read': permission('project.read'),
  'calculation.read': permission('project.read'),
  'budget.read': permission('project.read'),
  'comparison.read': permission('project.read'),
  'project.create': permission('scenario.write'),
  'project.update': permission('scenario.write'),
  'project.archive': permission('scenario.write'),
  'project.unarchive': permission('scenario.write'),
  'scenario.create': permission('scenario.write'),
  'scenario.rename': permission('scenario.write'),
  'scenario.revise': permission('scenario.write'),
  'scenario.clone': {
    kind: 'all_permissions',
    permissions: ['project.read', 'scenario.write'],
  },
  'scenario.archive': permission('scenario.write'),
  'scenario.unarchive': permission('scenario.write'),
  'calculation.run': permission('scenario.write'),
  'comparison.create': permission('scenario.write'),
  'experiment.create': permission('scenario.write'),
  'scenario.import': permission('scenario.write'),
  'public_link.issue': permission('scenario.write'),
  'public_link.revoke': {
    kind: 'any_permission',
    permissions: ['scenario.write', 'membership.manage'],
  },
  'public_link.list_revision': permission('project.read'),
  'public_link.list_organization': permission('membership.manage'),
  'public_link.read': { kind: 'valid_token' },
  'budget.approve': permission('budget.approve'),
  'budget.supersede': permission('budget.approve'),
  'budget.withdraw': permission('budget.approve'),
  'organization.rename': permission('membership.manage'),
  'membership.list': permission('membership.manage'),
  'membership.change_roles': permission('membership.manage'),
  'membership.remove': permission('membership.manage'),
  'membership.leave': { kind: 'active_membership' },
  'invitation.create': permission('membership.manage'),
  'invitation.revoke': permission('membership.manage'),
  'invitation.accept': { kind: 'verified_email' },
  'invitation.decline': { kind: 'verified_email' },
  'audit.read': permission('membership.manage'),
  'calculation.failure_list': permission('membership.manage'),
  'catalog.read': { kind: 'public' },
  'catalog.edit': permission('catalog.edit'),
  'catalog.publish': permission('catalog.publish'),
  'contract.read': { kind: 'active_membership' },
  'contract.manage': permission('contract.manage'),
  'billing.read': permission('billing.read'),
  'billing.manage': permission('billing.manage'),
  'actuals.read': permission('billing.read'),
  'actuals.periods_create': {
    kind: 'all_permissions',
    permissions: ['billing.read', 'budget.approve'],
  },
  'platform_role.list': { kind: 'platform_role', role: 'platform_admin' },
  'platform_role.grant': { kind: 'platform_role', role: 'platform_admin' },
  'platform_role.revoke': { kind: 'platform_role', role: 'platform_admin' },
} as const

describe('requiredPermission', () => {
  it('동작별 필요 권한 표의 모든 동작에 요구 조건이 정의되어 있고, 표와 같다', () => {
    expect([...PLATFORM_ACTIONS].sort()).toEqual(Object.keys(EXPECTED).sort())
    for (const [action, expected] of Object.entries(EXPECTED)) {
      expect(requiredPermission(action as PlatformAction), action).toEqual(expected)
    }
  })

  it('표에 없는 동작은 권한 확인 없이 실행할 수 없다', () => {
    expect(() => requiredPermission('unlisted.action' as PlatformAction)).toThrow()
  })
})
