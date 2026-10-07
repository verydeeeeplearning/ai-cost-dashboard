import type { OrganizationRole, PlatformRole } from './roles'

export const PERMISSIONS = [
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
] as const
export type Permission = (typeof PERMISSIONS)[number]

export type PermissionScope =
  { readonly kind: 'organization'; readonly organizationId: string } | { readonly kind: 'public' }

/** 계획의 역할과 권한 표다. 플랫폼 관리자 역할에는 조직 권한이나 기준정보 발행 권한이 없다. */
export const ROLE_PERMISSIONS: Readonly<
  Record<OrganizationRole | PlatformRole, readonly Permission[]>
> = Object.freeze({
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
  price_publisher: ['catalog.edit', 'catalog.publish'],
  platform_admin: [],
})
