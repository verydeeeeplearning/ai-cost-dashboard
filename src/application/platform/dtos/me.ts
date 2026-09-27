import type { OrganizationRole, PlatformRole } from '@/domain/platform/access/roles'
import type { Permission } from '@/domain/platform/access/permissions'

export interface OrganizationSummary {
  readonly id: string
  readonly name: string
  readonly kind: 'personal' | 'team'
  readonly roles: readonly OrganizationRole[]
  readonly permissions: readonly Permission[]
  readonly memberCount: number
  readonly joinedAt: string
  readonly createdAt: string
}

export interface MeDto {
  readonly provisioned: boolean
  readonly user: {
    readonly id: string
    readonly email: string | null
    readonly displayName: string | null
  } | null
  readonly organizations: readonly OrganizationSummary[]
  readonly platformRoles: readonly PlatformRole[]
  readonly pendingInvitationCount: number
}

export const UNPROVISIONED_ME: MeDto = Object.freeze({
  provisioned: false,
  user: null,
  organizations: [],
  platformRoles: [],
  pendingInvitationCount: 0,
})
