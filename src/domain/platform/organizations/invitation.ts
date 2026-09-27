import type { OrganizationRole } from '@/domain/platform/access/roles'
import { PlatformDomainError } from '@/domain/platform/platform-error'
import { normalizeMembershipRoles } from './membership'
import { promoteOrganizationToTeam, type Organization } from './organization'

const INVITATION_DURATION_MS = 7 * 24 * 60 * 60 * 1000

export interface Invitation {
  readonly id: string
  readonly organizationId: string
  readonly email: string
  readonly roles: readonly OrganizationRole[]
  readonly status: 'pending' | 'accepted' | 'declined' | 'revoked'
  readonly expiresAt: Date
}

export function normalizeInvitationEmail(email: string): string {
  return email.trim().toLowerCase()
}

export function createInvitation(input: {
  readonly id: string
  readonly organizationId: string
  readonly email: string
  readonly roles: readonly OrganizationRole[]
  readonly createdAt: Date
}): Invitation {
  const email = normalizeInvitationEmail(input.email)
  if (email.length === 0) {
    throw new PlatformDomainError('VALIDATION_FAILED', '초대 이메일을 입력해야 한다.')
  }
  return {
    id: input.id,
    organizationId: input.organizationId,
    email,
    roles: normalizeMembershipRoles(input.roles),
    status: 'pending',
    expiresAt: new Date(input.createdAt.getTime() + INVITATION_DURATION_MS),
  }
}

/** 개인 조직의 첫 초대를 생성할 때 조직 종류도 함께 변경한다. */
export function createOrganizationInvitation(
  organization: Organization,
  input: {
    readonly id: string
    readonly email: string
    readonly roles: readonly OrganizationRole[]
    readonly createdAt: Date
  },
): { readonly organization: Organization; readonly invitation: Invitation } {
  const invitation = createInvitation({
    ...input,
    organizationId: organization.id,
  })
  return { organization: promoteOrganizationToTeam(organization), invitation }
}

export function isInvitationExpired(invitation: Invitation, now: Date): boolean {
  return now.getTime() >= invitation.expiresAt.getTime()
}

function requirePending(invitation: Invitation): void {
  if (invitation.status !== 'pending') {
    throw new PlatformDomainError('INVITATION_NOT_PENDING', '이미 처리한 초대다.')
  }
}

function requireMatchingEmail(invitation: Invitation, verifiedEmail: string): void {
  if (normalizeInvitationEmail(verifiedEmail) !== invitation.email) {
    throw new PlatformDomainError(
      'INVITATION_EMAIL_MISMATCH',
      '초대 이메일이 확인된 이메일과 다르다.',
    )
  }
}

export function acceptInvitation(
  invitation: Invitation,
  verifiedEmail: string,
  now: Date,
): Invitation {
  requirePending(invitation)
  if (isInvitationExpired(invitation, now)) {
    throw new PlatformDomainError('INVITATION_EXPIRED', '초대가 만료되었다.')
  }
  requireMatchingEmail(invitation, verifiedEmail)
  return { ...invitation, status: 'accepted' }
}

export function declineInvitation(invitation: Invitation, verifiedEmail: string): Invitation {
  requirePending(invitation)
  requireMatchingEmail(invitation, verifiedEmail)
  return { ...invitation, status: 'declined' }
}

export function revokeInvitation(invitation: Invitation): Invitation {
  requirePending(invitation)
  return { ...invitation, status: 'revoked' }
}
