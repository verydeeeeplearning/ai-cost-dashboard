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
] as const
export type Permission = (typeof PERMISSIONS)[number]

export type PermissionScope =
  { readonly kind: 'organization'; readonly organizationId: string } | { readonly kind: 'public' }

/** 계획의 역할과 권한 표다. 플랫폼 관리자 역할에는 조직 권한이나 기준정보 발행 권한이 없다. */
export const ROLE_PERMISSIONS: Readonly<
  Record<OrganizationRole | PlatformRole, readonly Permission[]>
> = Object.freeze({
  viewer: ['project.read'],
  editor: ['project.read', 'scenario.write'],
  budget_approver: ['project.read', 'budget.approve', 'billing.read'],
  admin: [
    'project.read',
    'scenario.write',
    'budget.approve',
    'membership.manage',
    'contract.manage',
    'billing.read',
    'billing.manage',
  ],
  price_publisher: ['catalog.edit', 'catalog.publish'],
  platform_admin: [],
})
