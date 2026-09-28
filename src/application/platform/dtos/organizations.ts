import type { OrganizationRole } from '@/domain/platform/access/roles'

export interface InvitationDto {
  readonly id: string
  readonly organization: { readonly id: string; readonly name: string }
  readonly email: string | null
  readonly roles: readonly OrganizationRole[]
  readonly status: 'pending' | 'expired' | 'accepted' | 'declined' | 'revoked'
  readonly invitedBy: {
    readonly id: string
    readonly displayName: string | null
    readonly isDeleted?: boolean
  }
  readonly createdAt: string
  readonly expiresAt: string
}
