import { InvalidArgumentError } from '@/domain/errors/domain-error'
import type { Permission } from './permissions'
import type { PlatformRole } from './roles'

export type PermissionRequirement =
  | { readonly kind: 'permission'; readonly permission: Permission }
  | { readonly kind: 'all_permissions'; readonly permissions: readonly Permission[] }
  | { readonly kind: 'any_permission'; readonly permissions: readonly Permission[] }
  | { readonly kind: 'active_membership' }
  | { readonly kind: 'verified_email' }
  | { readonly kind: 'public' }
  | { readonly kind: 'valid_token' }
  | { readonly kind: 'platform_role'; readonly role: PlatformRole }

const permission = (value: Permission): PermissionRequirement => ({
  kind: 'permission',
  permission: value,
})

/** 동작별 필요 권한 표다. 명시되지 않은 동작은 실행할 수 없다. */
const REQUIREMENTS = {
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
  'scenario.clone': { kind: 'all_permissions', permissions: ['project.read', 'scenario.write'] },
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
  'enterprise.read': permission('enterprise.read'),
  'enterprise.write': {
    kind: 'all_permissions',
    permissions: ['enterprise.read', 'enterprise.write'],
  },
  'decision.record': {
    kind: 'all_permissions',
    permissions: ['enterprise.read', 'decision.record'],
  },
  'resource.manage': {
    kind: 'all_permissions',
    permissions: ['enterprise.read', 'resource.manage'],
  },
  'commercial_contract.read': permission('commercial_contract.read'),
  'commercial_contract.manage': {
    kind: 'all_permissions',
    permissions: ['commercial_contract.read', 'commercial_contract.manage'],
  },
  'portfolio.write': {
    kind: 'all_permissions',
    permissions: ['enterprise.read', 'portfolio.write'],
  },
  'portfolio.approve': {
    kind: 'all_permissions',
    permissions: ['enterprise.read', 'portfolio.approve'],
  },
  'measurement.read': permission('measurement.read'),
  'measurement.manage': permission('measurement.manage'),
  'measurement.import': permission('measurement.manage'),
  'measurement.confirm': permission('measurement.manage'),
  'measurement.replace': permission('measurement.manage'),
  'value.read': permission('value.read'),
  'value.write': permission('value.write'),
  'value.review': permission('value.review'),
  'tca.read_summary': permission('project.read'),
  'outcome_definition.read': permission('project.read'),
  'tca.revise_plan': permission('scenario.write'),
  'outcome_definition.revise': permission('scenario.write'),
  'goodput.evaluate': permission('scenario.write'),
  'tca.revise_actual': permission('billing.manage'),
  'value.read_summary': permission('project.read'),
  'value.read_detail': permission('value.read'),
  'value.create': permission('value.write'),
  'value.revise': permission('value.write'),
  'economic_evaluation.run': permission('project.read'),
  'economic_evaluation.read': permission('project.read'),
  'economic_evaluation.export': permission('project.read'),
  'actuals.read': permission('billing.read'),
  'actuals.periods_create': {
    kind: 'all_permissions',
    permissions: ['billing.read', 'budget.approve'],
  },
  'platform_role.list': { kind: 'platform_role', role: 'platform_admin' },
  'platform_role.grant': { kind: 'platform_role', role: 'platform_admin' },
  'platform_role.revoke': { kind: 'platform_role', role: 'platform_admin' },
} as const satisfies Readonly<Record<string, PermissionRequirement>>

export type PlatformAction = keyof typeof REQUIREMENTS
export const PLATFORM_ACTIONS: readonly PlatformAction[] = Object.freeze(
  Object.keys(REQUIREMENTS) as PlatformAction[],
)

export function requiredPermission(action: PlatformAction): PermissionRequirement {
  const requirement = REQUIREMENTS[action]
  if (requirement === undefined) {
    throw new InvalidArgumentError(`정의되지 않은 플랫폼 동작이다: ${action}`)
  }
  return requirement
}
