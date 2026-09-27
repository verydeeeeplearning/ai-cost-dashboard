import type { Membership } from './membership'
import { PlatformDomainError } from '@/domain/platform/platform-error'

export interface Organization {
  readonly id: string
  readonly name: string
  readonly kind: 'personal' | 'team'
  readonly createdBy: string
  readonly createdAt: Date
}

export function normalizeOrganizationName(name: string): string {
  const normalized = name.trim()
  if (normalized.length < 1 || normalized.length > 80) {
    throw new PlatformDomainError('VALIDATION_FAILED', '조직 이름은 1~80자여야 한다.')
  }
  return normalized
}

export function createPersonalOrganization(
  id: string,
  createdBy: string,
  createdAt: Date,
): { readonly organization: Organization; readonly membership: Membership } {
  return {
    organization: { id, name: '내 조직', kind: 'personal', createdBy, createdAt },
    membership: {
      organizationId: id,
      userId: createdBy,
      roles: ['admin'],
      status: 'active',
      joinedAt: createdAt,
    },
  }
}

export function renameOrganization(organization: Organization, name: string): Organization {
  return { ...organization, name: normalizeOrganizationName(name) }
}

/** 첫 초대를 만들 때 개인 조직을 팀 조직으로 전환한다. */
export function promoteOrganizationToTeam(organization: Organization): Organization {
  return organization.kind === 'team' ? organization : { ...organization, kind: 'team' }
}
