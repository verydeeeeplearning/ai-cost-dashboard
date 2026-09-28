import type { PlatformRole } from '@/domain/platform/access/roles'

export interface PlatformRoleUserDto {
  readonly user: {
    readonly id: string
    readonly email: string | null
    readonly displayName: string | null
  }
  readonly roles: readonly {
    readonly role: PlatformRole
    readonly source: 'environment' | 'admin'
    readonly grantedBy: string | null
    readonly grantedAt: string
  }[]
}

export interface PlatformRoleListDto {
  readonly items: readonly PlatformRoleUserDto[]
  readonly nextCursor: string | null
}

export interface PlatformRoleQuery {
  readonly userId?: string
  readonly email?: string
  readonly cursor?: string
}
