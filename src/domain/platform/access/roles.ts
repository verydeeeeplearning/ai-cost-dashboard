/** 조직 범위에서만 권한을 부여하는 역할이다. */
export const ORGANIZATION_ROLES = ['viewer', 'editor', 'budget_approver', 'admin'] as const
export type OrganizationRole = (typeof ORGANIZATION_ROLES)[number]

/** 공개 기준정보 발행과 플랫폼 관리에 사용하는 역할이다. */
export const PLATFORM_ROLES = ['price_publisher', 'platform_admin'] as const
export type PlatformRole = (typeof PLATFORM_ROLES)[number]
